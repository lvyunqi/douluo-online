"""Restricted SSH publisher for the Douluo Online game server."""

from __future__ import annotations

import hashlib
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


def status_command(root: str, service: str) -> str:
    qroot = shlex.quote(root)
    qservice = shlex.quote(service)
    return (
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


def wait_for_health(client, root: str, service: str) -> str:
    deadline = time.monotonic() + 18
    while True:
        health = remote(client, status_command(root, service))
        fields = set(health.splitlines())
        if {"service=active", "web=200", "web_asset_lab=200", "api=200"} <= fields:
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


def make_archive(dist: Path, release_id: str, server: Path | None) -> tuple[Path, dict]:
    manifest, files = dist_manifest(dist)
    manifest["release_id"] = release_id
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
        for path, relative in files:
            info = tarfile.TarInfo(f"dist/{relative}")
            data = path.read_bytes()
            info.size = len(data)
            info.mode = 0o644
            info.mtime = int(time.time())
            archive.addfile(info, __import__("io").BytesIO(data))
            if relative == "index.html":
                compatibility = tarfile.TarInfo("dist/alpha/index.html")
                compatibility.size = len(data)
                compatibility.mode = 0o644
                compatibility.mtime = int(time.time())
                archive.addfile(compatibility, __import__("io").BytesIO(data))
        data = json.dumps(manifest, ensure_ascii=False, sort_keys=True).encode("utf-8")
        info = tarfile.TarInfo("META/deployment.json")
        info.size = len(data)
        info.mode = 0o644
        info.mtime = int(time.time())
        archive.addfile(info, __import__("io").BytesIO(data))
    return archive_path, manifest


def upload_and_switch(client, root: str, service: str, archive: Path, release_id: str) -> dict:
    stage = root_path(root, ".deploy-staging", f"{release_id}.tgz")
    release = root_path(root, "releases", release_id)
    next_link = root_path(root, f"current.next.{release_id}")
    previous = remote(client, f"readlink {shlex.quote(root_path(root, 'current'))}").strip()
    if not previous:
        fail("The current deployment link is missing")
    remote(
        client,
        "set -eu; "
        f"install -d -m 0700 {shlex.quote(root_path(root, '.deploy-staging'))}; "
        f"install -d -m 0755 {shlex.quote(root_path(root, 'releases'))}"
    )
    sftp = client.open_sftp()
    try:
        sftp.put(str(archive), stage)
    finally:
        sftp.close()
    qstage = shlex.quote(stage)
    qrelease = shlex.quote(release)
    qroot_current = shlex.quote(root_path(root, "current"))
    qnext = shlex.quote(next_link)
    remote(
        client,
        "set -eu; "
        f"test ! -e {qrelease}; install -d -m 0755 {qrelease}; "
        f"tar -xzf {qstage} -C {qrelease}; "
        f"test -f {qrelease}/dist/index.html; "
        f"if test ! -e {qrelease}/demo-server; then install -m 0755 {qroot_current}/demo-server {qrelease}/demo-server; fi; "
        f"test -x {qrelease}/demo-server; "
        f"printf '%s\\n' {shlex.quote(release_id)} > {qrelease}/RELEASE; "
        f"ln -s releases/{shlex.quote(release_id)} {qnext}; mv -Tf {qnext} {qroot_current}"
    )
    try:
        remote(client, f"systemctl restart {shlex.quote(service)}", timeout=45)
        health = wait_for_health(client, root, service)
    except Exception:
        rollback_link = root_path(root, f"current.rollback.{release_id}")
        remote(
            client,
            "set +e; "
            f"ln -s {shlex.quote(previous)} {shlex.quote(rollback_link)}; "
            f"mv -Tf {shlex.quote(rollback_link)} {qroot_current}; "
            f"systemctl restart {shlex.quote(service)} >/dev/null 2>&1"
        )
        raise
    finally:
        remote(client, f"rm -f {qstage}")
    return {"release": release_id, "health": health}


def rollback(client, root: str, service: str, target: str) -> dict:
    release = root_path(root, "releases", target)
    current = root_path(root, "current")
    link = root_path(root, f"current.rollback.{target}")
    remote(client, f"set -eu; test -d {shlex.quote(release)}; ln -s releases/{shlex.quote(target)} {shlex.quote(link)}; mv -Tf {shlex.quote(link)} {shlex.quote(current)}; systemctl restart {shlex.quote(service)}")
    health = wait_for_health(client, root, service)
    return {"release": target, "health": health}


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
            result = remote(client, status_command(root, service))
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
            archive, manifest = make_archive(dist, release_id, Path(server_path) if server_path else None)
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
