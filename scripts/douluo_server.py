"""Restricted SSH publisher for the Douluo Online game server."""

from __future__ import annotations

import hashlib
import io
import ipaddress
import json
import posixpath
import re
import shlex
import sys
import tarfile
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from uuid import uuid4


ROOT = "/www/wwwroot/game/douluo-online"
SERVICE = "douluo-online.service"
RELEASE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
MAX_FILES = 20_000
MAX_BYTES = 512 * 1024 * 1024


def fail(message: str) -> None:
    raise RuntimeError(message)


def safe_name(value: str | None, label: str) -> str | None:
    if value is None or value == "":
        return None
    if not RELEASE_RE.fullmatch(value):
        fail(f"{label} contains unsupported characters")
    return value


def connect(payload: dict):
    sys.path.insert(0, payload["paramiko_path"])
    import paramiko

    client = paramiko.SSHClient()
    known_hosts = Path(payload["known_hosts"])
    if not known_hosts.is_file():
        fail("The pinned OpenSSH known_hosts file is missing")
    client.load_host_keys(str(known_hosts))
    client.set_missing_host_key_policy(paramiko.RejectPolicy())
    client.connect(
        hostname=payload["host"],
        port=int(payload["port"]),
        username=payload["username"],
        password=payload.pop("password"),
        look_for_keys=False,
        allow_agent=False,
        timeout=15,
        banner_timeout=15,
        auth_timeout=20,
    )
    return client


def remote(client, command: str, timeout: int = 30) -> str:
    stdin, stdout, stderr = client.exec_command(command, timeout=timeout)
    stdin.close()
    output = stdout.read().decode("utf-8", "replace")
    error = stderr.read().decode("utf-8", "replace")
    status = stdout.channel.recv_exit_status()
    if status:
        detail = " ".join(error.split())[:240]
        fail(f"Remote operation failed ({status})" + (f": {detail}" if detail else ""))
    return output.strip()


def root_path(root: str, *parts: str) -> str:
    if root != ROOT:
        fail("The deployment root is not the managed Douluo root")
    return posixpath.join(root, *parts)


def gm_url(client, service: str) -> str | None:
    bind = remote(
        client,
        """bind=$(sed -n 's/^DOULUO_GM_BIND=//p' /etc/douluo-online/gm.env 2>/dev/null); """
        f"if test -z \"$bind\"; then pid=$(systemctl show {shlex.quote(service)} -p MainPID --value); "
        'if test "${pid:-0}" -gt 0 && test -r "/proc/$pid/environ"; then '
        """bind=$(tr '\\000' '\\n' <"/proc/$pid/environ" | sed -n 's/^DOULUO_GM_BIND=//p'); fi; fi; """
        """printf '%s\\n' "$bind" """,
    )
    if not bind:
        return None
    host, _, port = bind.rpartition(":")
    address = ipaddress.ip_address(host.strip("[]"))
    if not address.is_loopback or not re.fullmatch(r"[0-9]{1,5}", port) or not 1 <= int(port) <= 65535:
        fail("GM health checks require a loopback bind and a valid port")
    host = f"[{address}]" if address.version == 6 else str(address)
    return f"http://{host}:{int(port)}"


def status_command(root: str, service: str, gm: str | None = None) -> str:
    qroot = shlex.quote(root)
    qservice = shlex.quote(service)
    command = (
        "set +e; "
        f"current=$(readlink -f {qroot}/current 2>/dev/null || true); "
        f"active=$(systemctl is-active {qservice} 2>/dev/null || true); "
        f"enabled=$(systemctl is-enabled {qservice} 2>/dev/null || true); "
        f"web=$(curl -sS -o /dev/null -w '%{{http_code}}' --max-time 5 http://127.0.0.1:6677/ 2>/dev/null); web=${{web:-000}}; "
        f"web_alpha=$(curl -sS -o /dev/null -w '%{{http_code}}' --max-time 5 http://127.0.0.1:6677/alpha/ 2>/dev/null); web_alpha=${{web_alpha:-000}}; "
        f"web_asset_lab=$(curl -sS -o /dev/null -w '%{{http_code}}' --max-time 5 http://127.0.0.1:6677/asset-lab/ 2>/dev/null); web_asset_lab=${{web_asset_lab:-000}}; "
        f"api=$(curl -sS -o /dev/null -w '%{{http_code}}' --max-time 5 http://127.0.0.1:7788/health 2>/dev/null); api=${{api:-000}}; "
        "printf 'current=%s\\nservice=%s\\nenabled=%s\\nweb=%s\\nweb_alpha=%s\\nweb_asset_lab=%s\\napi=%s\\n' "
        '"$current" "$active" "$enabled" "$web" "$web_alpha" "$web_asset_lab" "$api"'
    )
    if gm:
        index = shlex.quote(gm + "/")
        overview = shlex.quote(gm + "/api/gm/overview")
        command += (
            f"; gm_web=$(curl --noproxy '*' -s -o /dev/null -w '%{{http_code}}' --max-time 3 {index}); "
            f"gm_api=$(curl --noproxy '*' -s -o /dev/null -w '%{{http_code}}' --max-time 3 {overview}); "
            """printf 'gm_web=%s\\ngm_api=%s\\n' "${gm_web:-000}" "${gm_api:-000}" """
        )
    return command


def wait_for_health(client, root: str, service: str, gm: str | None) -> str:
    deadline = time.monotonic() + 18
    expected = {"service=active", "web=200", "web_asset_lab=200", "api=200"}
    if gm:
        expected.update({"gm_web=200", "gm_api=401"})
    while True:
        health = remote(client, status_command(root, service, gm))
        fields = set(health.splitlines())
        if expected <= fields:
            return health
        if time.monotonic() >= deadline:
            fail("Release health checks timed out: " + " ".join(health.splitlines()))
        time.sleep(0.5)


def diagnose_command(root: str, service: str) -> str:
    qroot = shlex.quote(root)
    qservice = shlex.quote(service)
    return (
        "set +e; "
        f"printf 'current=%s\\n' \"$(readlink -f {qroot}/current 2>/dev/null || true)\"; "
        f"systemctl show {qservice} -p ActiveState -p SubState -p Result -p MainPID -p ExecMainCode -p ExecMainStatus -p NRestarts --no-pager 2>/dev/null; "
        f"printf 'root_mode=%s\\n' \"$(stat -c '%a' {qroot} 2>/dev/null || true)\"; "
        f"printf 'release_mode=%s\\n' \"$(stat -c '%a' {qroot}/current 2>/dev/null || true)\"; "
        f"printf 'binary_mode=%s\\n' \"$(stat -c '%a' {qroot}/current/demo-server 2>/dev/null || true)\"; "
        f"printf 'binary_executable=%s\\n' \"$(test -x {qroot}/current/demo-server && printf yes || printf no)\"; "
        f"printf 'web_root=%s\\n' \"$(test -d {qroot}/current/dist && printf present || printf missing)\"; "
        f"printf 'path_chain\\n'; namei -l {qroot}/current 2>/dev/null | tail -n 12; "
        f"journalctl -u {qservice} --since '10 minutes ago' --no-pager -o cat 2>/dev/null | grep -E '^east-gate realtime players=[0-9]+ [A-Za-z0-9_ =(),]+$' | tail -n 3; "
        f"journalctl -u {qservice} --since '10 minutes ago' --no-pager -o cat 2>/dev/null | grep -Ei 'failed at step (CHDIR|EXEC)|permission denied' | tail -n 6; "
        f"journalctl -u {qservice} --since '10 minutes ago' --no-pager -o cat 2>/dev/null | awk 'BEGIN {{ p=0; m=0; a=0; c=0; d=0; f=0; e=0 }} tolower($0) ~ /permission denied/ {{p++}} tolower($0) ~ /no such file/ {{m++}} tolower($0) ~ /address already in use/ {{a++}} tolower($0) ~ /connection refused/ {{c++}} tolower($0) ~ /database|postgres/ {{d++}} tolower($0) ~ /panic|fatal/ {{f++}} tolower($0) ~ /error|failed/ {{e++}} END {{ printf \"log_permission_denied=%d\\nlog_missing_file=%d\\nlog_port_conflict=%d\\nlog_connection_refused=%d\\nlog_database=%d\\nlog_fatal=%d\\nlog_error=%d\\n\", p,m,a,c,d,f,e }}'"
    )


def inventory_command(root: str, service: str) -> str:
    qroot = shlex.quote(root)
    qservice = shlex.quote(service)
    return (
        "set +e; "
        f"printf 'root=%s\\n' {qroot}; "
        f"printf 'current=%s\\n' \"$(readlink -f {qroot}/current 2>/dev/null || true)\"; "
        f"printf 'service=%s\\n' \"$(systemctl is-active {qservice} 2>/dev/null || true)\"; "
        f"find {qroot}/releases -mindepth 1 -maxdepth 1 -type d -printf '%f\\n' 2>/dev/null | sort -r | head -n 12 | sed 's/^/release=/'"
    )


def dist_manifest(dist: Path) -> tuple[dict, list[tuple[Path, str]]]:
    if dist.is_symlink() or not dist.is_dir():
        fail("The dist path must be a regular directory")
    files: list[tuple[Path, str]] = []
    digest = hashlib.sha256()
    total = 0
    for path in sorted(dist.rglob("*")):
        if path.is_symlink():
            fail("Symlinks are not allowed in the web dist")
        if path.is_dir():
            continue
        if not path.is_file():
            fail("The web dist contains an unsupported filesystem entry")
        relative = path.relative_to(dist).as_posix()
        if relative.startswith("../") or relative == "..":
            fail("The web dist contains an unsafe path")
        size = path.stat().st_size
        total += size
        if len(files) >= MAX_FILES or total > MAX_BYTES:
            fail("The web dist exceeds the deployment bounds")
        content = path.read_bytes()
        digest.update(relative.encode("utf-8"))
        digest.update(b"\0")
        digest.update(content)
        files.append((path, relative))
    if not any(relative == "index.html" for _, relative in files):
        fail("The web dist does not contain index.html")
    return (
        {
            "kind": "web-only",
            "dist_sha256": digest.hexdigest(),
            "file_count": len(files),
            "byte_count": total,
            "created_utc": datetime.now(timezone.utc).isoformat(),
        },
        files,
    )


def make_archive(dist: Path, release_id: str, server: Path | None, gm_dist: Path | None = None) -> tuple[Path, dict]:
    manifest, files = dist_manifest(dist)
    manifest["release_id"] = release_id
    directories = [("dist", files)]
    if gm_dist is not None:
        gm_manifest, gm_files = dist_manifest(gm_dist)
        manifest["gm_dist_sha256"] = gm_manifest["dist_sha256"]
        directories.append(("gm-dist", gm_files))
    if server is not None:
        if server.is_symlink() or not server.is_file() or server.stat().st_size > 64 * 1024 * 1024:
            fail("The server artifact must be a regular Linux executable")
        with server.open("rb") as stream:
            header = stream.read(20)
        if header[:6] != b"\x7fELF\x02\x01" or header[18:20] != b"\x3e\x00":
            fail("The server artifact must be an x86-64 Linux executable")
        manifest["kind"] = "web-and-server"
        manifest["server_sha256"] = hashlib.sha256(server.read_bytes()).hexdigest()
    handle = tempfile.NamedTemporaryFile(prefix="douluo-web-", suffix=".tgz", delete=False)
    archive_path = Path(handle.name)
    handle.close()
    with tarfile.open(archive_path, "w:gz") as archive:
        if server is not None:
            info = archive.gettarinfo(str(server), arcname="demo-server")
            info.mode = 0o755
            with server.open("rb") as stream:
                archive.addfile(info, stream)
        for directory, assets in directories:
            for path, relative in assets:
                info = tarfile.TarInfo(f"{directory}/{relative}")
                data = path.read_bytes()
                info.size = len(data)
                info.mode = 0o644
                info.mtime = int(time.time())
                archive.addfile(info, io.BytesIO(data))
                if info.name == "dist/index.html":
                    info.name = "dist/alpha/index.html"
                    archive.addfile(info, io.BytesIO(data))
        data = json.dumps(manifest, ensure_ascii=False, sort_keys=True).encode("utf-8")
        info = tarfile.TarInfo("META/deployment.json")
        info.size = len(data)
        info.mode = 0o644
        info.mtime = int(time.time())
        archive.addfile(info, io.BytesIO(data))
    return archive_path, manifest


def active_release(client, root: str) -> str:
    previous = remote(client, f"readlink {shlex.quote(root_path(root, 'current'))}")
    if not previous:
        fail("The current deployment link is missing")
    return previous


def switch_release(client, root: str, service: str, release_id: str, previous: str, gm: str | None) -> dict:
    current = shlex.quote(root_path(root, "current"))
    pending = shlex.quote(root_path(root, f"current.next.{uuid4().hex}"))
    target = shlex.quote(f"releases/{release_id}")
    prior = shlex.quote(previous)
    qservice = shlex.quote(service)
    remote(
        client,
        "set -eu; "
        f"test \"$(readlink {current})\" = {prior}; "
        f"test -d {shlex.quote(root_path(root, 'releases', release_id))}; "
        f"ln -s {target} {pending}; mv -Tf {pending} {current}"
    )
    try:
        remote(client, f"systemctl restart {qservice}", timeout=45)
        health = wait_for_health(client, root, service, gm)
    except Exception:
        remote(
            client,
            "set -eu; "
            f"if test \"$(readlink {current})\" = {target}; then "
            f"ln -s {prior} {pending}; mv -Tf {pending} {current}; "
            f"systemctl restart {qservice}; fi",
            timeout=45,
        )
        raise
    return {"release": release_id, "health": health}


def upload_and_switch(client, root: str, service: str, archive: Path, release_id: str) -> dict:
    staging = root_path(root, ".deploy-staging")
    stage = root_path(root, ".deploy-staging", f"{release_id}-{uuid4().hex}.tgz")
    qstage = shlex.quote(stage)
    qrelease = shlex.quote(root_path(root, "releases", release_id))
    current = shlex.quote(root_path(root, "current"))
    previous = active_release(client, root)
    gm = gm_url(client, service)
    remote(
        client,
        "set -eu; "
        f"install -d -m 0700 {shlex.quote(staging)}; "
        f"install -d -m 0755 {shlex.quote(root_path(root, 'releases'))}",
    )
    try:
        with client.open_sftp() as sftp:
            sftp.put(str(archive), stage)
        remote(
            client,
            "set -eu; "
            f"test \"$(readlink {current})\" = {shlex.quote(previous)}; "
            f"mkdir -m 0755 {qrelease}; "
            f"tar -xzf {qstage} -C {qrelease}; "
            f"test -f {qrelease}/dist/index.html; "
            f"if test ! -e {qrelease}/demo-server; then install -m 0755 {current}/demo-server {qrelease}/demo-server; fi; "
            f"test -x {qrelease}/demo-server; "
            f"if test ! -e {qrelease}/gm-dist && test -f {current}/gm-dist/index.html; "
            f"then cp -a {current}/gm-dist {qrelease}/gm-dist; fi; "
            f"printf '%s\\n' {shlex.quote(release_id)} > {qrelease}/RELEASE",
        )
        return switch_release(client, root, service, release_id, previous, gm)
    finally:
        remote(client, f"rm -f -- {qstage}")


def rollback(client, root: str, service: str, target: str) -> dict:
    return switch_release(client, root, service, target, active_release(client, root), gm_url(client, service))


def main() -> int:
    payload = json.load(sys.stdin)
    action = payload.get("action")
    root = payload.get("deployment_root")
    service = payload.get("service") or SERVICE
    if root != ROOT or service != SERVICE:
        fail("The helper accepts only the managed Douluo deployment")
    client = None
    archive = None
    try:
        client = connect(payload)
        if action == "inventory":
            result = remote(client, inventory_command(root, service))
            print(json.dumps({"ok": True, "action": action, "output": result}, ensure_ascii=False))
        elif action in {"status", "health"}:
            result = remote(client, status_command(root, service, gm_url(client, service)))
            print(json.dumps({"ok": True, "action": action, "output": result}, ensure_ascii=False))
        elif action == "diagnose":
            result = remote(client, diagnose_command(root, service))
            print(json.dumps({"ok": True, "action": action, "output": result}, ensure_ascii=False))
        elif action == "deploy-web":
            dist = Path(payload.get("dist_path", ""))
            release_id = safe_name(payload.get("release_id"), "release ID")
            if release_id is None:
                stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M%S%f")
                release_id = f"local-web-{stamp}"
            server_path = payload.get("server_path")
            gm_dist = payload.get("gm_dist_path")
            archive, manifest = make_archive(
                dist, release_id, Path(server_path) if server_path else None, Path(gm_dist) if gm_dist else None,
            )
            result = upload_and_switch(client, root, service, archive, release_id)
            result["manifest"] = manifest
            print(json.dumps({"ok": True, "action": action, **result}, ensure_ascii=False))
        elif action == "rollback":
            target = safe_name(payload.get("target_release"), "target release")
            if target is None:
                fail("Rollback requires -TargetRelease")
            result = rollback(client, root, service, target)
            print(json.dumps({"ok": True, "action": action, **result}, ensure_ascii=False))
        else:
            fail("Unsupported Douluo server action")
        return 0
    except Exception as error:
        print(json.dumps({"ok": False, "error": str(error)[:400]}, ensure_ascii=False))
        return 1
    finally:
        if archive is not None:
            archive.unlink(missing_ok=True)
        if client is not None:
            client.close()


if __name__ == "__main__":
    raise SystemExit(main())
