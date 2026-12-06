import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { connect, find, sockets, testGuestPacket, until } from "./east-gate-probe.mjs";

const origin = process.env.DOULUO_TEST_ORIGIN ?? "http://127.0.0.1:7788";
const wsUrl = origin.replace(/^http/, "ws") + "/alpha/play";
const login = "test_" + randomBytes(6).toString("hex");
const password = randomBytes(3).toString("hex");
const newPassword = password + "new";
const credentials = { login, password };
const sessionTtl = 30 * 24 * 60 * 60;

async function api(path, status, body, cookie, requestOrigin = origin, testAccess = false) {
  const res = await fetch(origin + "/api/v1/" + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      Origin: requestOrigin,
      "X-Douluo-Request": "1",
      ...(cookie ? { Cookie: cookie } : {}),
      ...(testAccess ? { Authorization: `Bearer ${process.env.DOULUO_TEST_GUEST_TOKEN}` } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });
  assert.equal(res.status, status, path);
  assert.equal(res.headers.get("cache-control"), "no-store", path);
  return {
    cookie: res.headers.get("set-cookie"),
    data: res.status === 204 ? null : await res.json(),
  };
}

async function denied(packet, reason) {
  const ws = new WebSocket(wsUrl);
  sockets.push(ws);
  ws.binaryType = "arraybuffer";
  ws.addEventListener("open", () => ws.send(packet));
  let reply;
  let closed = false;
  ws.addEventListener("message", ({ data }) => { reply = [...new Uint8Array(data)]; });
  ws.addEventListener("close", () => { closed = true; });
  await until(() => closed, "rejected admission closes");
  assert.deepEqual(reply, [4, reason]);
}

const playTicket = async (cookie) =>
  Buffer.from((await api("characters/play-ticket", 200, {}, cookie)).data.secret, "hex");
const token = (setCookie) => setCookie.split(";")[0];
const age = (setCookie) => Number(/(?:^|; )Max-Age=(\d+)/.exec(setCookie)?.[1]);

try {
  await api("auth/register", 400, { login, password: password.slice(0, 5) });
  await api("auth/register", 403, credentials, undefined, "https://unrelated.example");
  await api("auth/me", 401);
  await denied(Uint8Array.of(7, ...randomBytes(32)), 5);
  await denied(Uint8Array.of(15, ...randomBytes(48)), 5);
  const guest = await connect(wsUrl, 2);
  const oldPosition = find(guest);
  const guestSecret = guest.credential.toString("hex");
  const preferences = [3, 1, 4, 2, 2, 1, 2, 3, 2, 1, 2, 0, 1, 2];
  guest.socket.send(Uint8Array.of(12, 1, 0, ...preferences));
  await until(() => guest.videoSaved, "guest video settings acknowledgement");
  assert.deepEqual(guest.videoSaved, { id: 1, status: 0 });
  const invalidClaim = {
    ...credentials, claim: { name: "无效游客", credential: randomBytes(32).toString("hex") },
  };
  await api("auth/register", 403, invalidClaim);
  await api("auth/register", 409, invalidClaim, undefined, origin, true);
  const account = await api("auth/register", 204, {
    ...credentials, claim: { name: "水月", credential: guestSecret },
  }, undefined, origin, true);
  assert.match(account.cookie, /^__Host-douluo=[0-9a-f]{64}; Secure; HttpOnly; SameSite=Lax; Path=\//);
  assert.equal(age(account.cookie), sessionTtl);
  const session = token(account.cookie);
  await api("characters/claim-guest", 403, { name: "水月", credential: guestSecret }, session);
  const { data: profile } = await api("auth/me", 200, undefined, session);
  assert.equal(profile.character.id, guest.id);
  assert.equal(profile.character.name, "水月");
  assert.equal(profile.character.appearance, null);
  assert.equal(profile.character.level, null);
  assert.equal(profile.character.stats, null);
  assert.equal(profile.character.birth, null);
  assert.equal(profile.character.respawn_point_id, null);
  assert.deepEqual(profile.character.elements.map((row) => row.element),
    ["metal", "wood", "water", "fire", "earth", "light", "dark", "ice", "wind"]);
  assert.ok(profile.character.elements.every((row) => row.damage_bps === 0 && row.resistance_bps === 0));
  await until(() => guest.closed, "binding releases old guest connection");
  await denied(testGuestPacket(guest.credential), 3);
  await api("auth/register", 409, { ...credentials, login: login.toUpperCase() });
  assert.equal((await api("characters", 200, { name: "重复建角" }, session)).data.id, guest.id);

  const { cookie: second } = await api("auth/login", 204, { login: login.toUpperCase(), password });
  const secondSession = token(second);
  assert.equal(age(second), sessionTtl);
  assert.equal((await api("auth/me", 200, undefined, secondSession)).data.character.id, guest.id);
  await api("characters/play-ticket", 409, {}, secondSession);
  await api("characters/awaken", 200, {}, secondSession);
  const admission = await api("characters/play-ticket", 200, {}, secondSession);
  assert.equal(admission.cookie, null, "entering the game does not reset the 30-day expiry");
  const ticket = Buffer.from(admission.data.secret, "hex");
  const player = await connect(wsUrl, undefined, ticket, 14);
  assert.equal(player.names.get(player.id), "水月");
  assert.deepEqual(find(player), oldPosition);
  assert.deepEqual(player.videoSettings, preferences);
  await denied(Uint8Array.of(14, ...ticket), 4);
  await denied(Uint8Array.of(14, ...await playTicket(session)), 2);

  const staleTicket = await playTicket(session);
  const { data: { secret: code } } = await api("auth/recovery-code", 200, { password }, session);
  await api("auth/reset-password", 400, { login, code, password: newPassword.slice(0, 5) });
  const reset = [1, 2].map(() => fetch(origin + "/api/v1/auth/reset-password", {
    method: "POST",
    headers: { Origin: origin, "X-Douluo-Request": "1", "Content-Type": "application/json" },
    body: JSON.stringify({ login, code, password: newPassword }),
    signal: AbortSignal.timeout(8000),
  }).then(async (res) => { await res.text(); return res.status; }));
  assert.deepEqual((await Promise.all(reset)).sort((a, b) => a - b), [204, 401]);
  await api("auth/me", 401, undefined, session);
  await api("auth/me", 401, undefined, secondSession);
  await denied(Uint8Array.of(14, ...staleTicket), 4);
  await until(() => player.closed, "password reset releases registered connection");
  await api("auth/login", 401, credentials);
  const { cookie: refreshed } = await api("auth/login", 204, { login, password: newPassword });
  assert.equal((await api("auth/me", 200, undefined, token(refreshed))).data.character.id, guest.id);
  const { cookie: cleared } = await api("auth/logout", 204, {}, token(refreshed));
  assert.match(cleared, /Max-Age=0/);
  await api("auth/me", 401, undefined, token(refreshed));

  const newcomer = await api("auth/register", 204, { login: login + "_new", password });
  const newcomerSession = token(newcomer.cookie);
  assert.equal((await api("auth/me", 200, undefined, newcomerSession)).data.character, null);
  await api("characters/play-ticket", 409, {}, newcomerSession);
  const appearance = {
    outfit: "ginkgo", hair: "swallow", face: "cel", skin: "tan",
    jaw: -0.25, eyes: 0.5, cheeks: 0, chin: 0.25, nose: -0.5,
  };
  await api("characters", 400, { name: "无效角色", appearance: { ...appearance, jaw: 2 } }, newcomerSession);
  await api("characters", 400, { name: "无效角色", appearance: { ...appearance, skin: "unsupported" } }, newcomerSession);
  const [{ data: character }, { data: retry }] = await Promise.all(
    [1, 2].map(() => api("characters", 200, { name: "新角色", appearance }, newcomerSession)),
  );
  assert.match(String(character.id), /^\d{8}$/);
  assert.notEqual(character.id, guest.id);
  assert.deepEqual(retry, character);

  const secondNewcomer = await api("auth/register", 204, { login: login + "_other", password });
  const otherSession = token(secondNewcomer.cookie);
  const { data: other } = await api("characters", 200, { name: "另一个新角色" }, otherSession);
  assert.notEqual(other.id, character.id);
  const birth = { city_id: "shrek", point_id: "shrek-east-gate", catalog_version: 1 };
  async function birthProfile(cookie) {
    const { data } = await api("auth/me", 200, undefined, cookie);
    assert.deepEqual(data.character.birth, birth);
    assert.equal(data.character.respawn_point_id, birth.point_id);
    return data.character;
  }
  const newcomerProfile = await birthProfile(newcomerSession);
  assert.equal(newcomerProfile.name, "新角色");
  assert.deepEqual(newcomerProfile.appearance, appearance);
  assert.equal((await birthProfile(otherSession)).appearance, null);
  await api("characters", 200, { name: "重复建角", appearance: { ...appearance, hair: "bob" } }, newcomerSession);
  const reLogin = await api("auth/login", 204, { login: login + "_new", password });
  assert.deepEqual((await birthProfile(token(reLogin.cookie))).appearance, appearance);
  const edit = { character_id: character.id, appearance: { ...appearance, hair: "bob", jaw: 0.75 } };
  await api("characters/appearance", 401, edit, session);
  await api("characters/appearance", 403, edit, newcomerSession, "https://unrelated.example");
  await api("characters/appearance", 404, edit, otherSession);
  await api("characters/appearance", 400, { ...edit, appearance: { ...appearance, jaw: 2 } }, newcomerSession);
  assert.deepEqual(await birthProfile(newcomerSession), newcomerProfile);
  await api("characters/appearance", 204, edit, newcomerSession);
  await api("characters/appearance", 204, edit, newcomerSession);
  assert.deepEqual(await birthProfile(token(reLogin.cookie)), { ...newcomerProfile, appearance: edit.appearance });
  assert.equal((await birthProfile(otherSession)).appearance, null);
  await api("characters/appearance", 204, { character_id: other.id, appearance }, otherSession);
  assert.deepEqual((await birthProfile(otherSession)).appearance, appearance);
  const newcomerCookie = token(reLogin.cookie);
  const [awakened, repeatedAwakening] = await Promise.all([
    api("characters/awaken", 200, {}, newcomerCookie),
    api("characters/awaken", 200, {}, newcomerCookie),
  ]);
  assert.deepEqual(repeatedAwakening.data, awakened.data, "concurrent awakening returns one saved result");
  const firstSoul = awakened.data.martial_souls[0];
  assert.equal(awakened.data.awakened, true);
  assert.equal(awakened.data.level, firstSoul.innate_level);
  assert.equal(awakened.data.xp_into_level, 0);
  assert.equal(awakened.data.title, awakened.data.level <= 10 ? "魂士" : "魂师");
  assert.ok(awakened.data.martial_souls.length === 1 || awakened.data.martial_souls.length === 2);
  assert.equal(awakened.data.stats.max_hp_centi, awakened.data.current_hp_centi);
  assert.equal(awakened.data.stats.max_sp_centi, awakened.data.current_sp_centi);
  assert.equal(awakened.data.free_attribute_points, 4 * (awakened.data.level - 1));
  assert.ok(awakened.data.xp_to_next_level > 0);
  assert.equal(awakened.data.pending_soul_rings.length, 0);

  if (awakened.data.free_attribute_points > 0) {
    const allocated = await api("characters/allocate", 200, {
      attribute: "strength", amount: 1, expected_revision: awakened.data.revision,
    }, newcomerCookie);
    assert.equal(allocated.data.revision, awakened.data.revision + 1);
    assert.equal(allocated.data.free_attribute_points, awakened.data.free_attribute_points - 1);
    assert.equal(allocated.data.stats.primary_eighths[0], awakened.data.stats.primary_eighths[0] + 8);
    assert.equal(allocated.data.stats.physical_attack_centi, awakened.data.stats.physical_attack_centi + 100);
    await api("characters/allocate", 409, {
      attribute: "strength", amount: 1, expected_revision: awakened.data.revision,
    }, newcomerCookie);
  } else {
    await api("characters/allocate", 409, { attribute: "strength", amount: 1, expected_revision: awakened.data.revision }, newcomerCookie);
  }
  await api("characters/awaken", 200, {}, otherSession);
  const fresh = await connect(wsUrl, 2, await playTicket(newcomerSession), 14);
  const freshPeer = await connect(wsUrl, undefined, await playTicket(otherSession), 14);
  assert.deepEqual(find(fresh), { id: character.id, x: 0, z: 0 });
  assert.deepEqual(find(freshPeer), { id: other.id, x: 0, z: 0 });
  await until(() => find(freshPeer, fresh.id), "new characters meet at the fixed spawn");
  await until(() => fresh.names.get(freshPeer.id) === "另一个新角色", "an existing player receives the newcomer name");
  assert.equal(fresh.names.get(fresh.id), "新角色");
  assert.equal(freshPeer.names.get(fresh.id), "新角色");
  assert.equal(freshPeer.names.get(freshPeer.id), "另一个新角色");
  const nameUpdates = fresh.nameUpdates;
  fresh.socket.send(Uint8Array.of(8, 1, 0, 12, 0));
  await until(() => fresh.ack === 1, "movement acknowledged");
  assert.equal(fresh.nameUpdates, nameUpdates, "movement does not retransmit the name table");

  const observer = await connect(wsUrl, 4);
  fresh.socket.send(Uint8Array.of(9, 42, 0, 4));
  await until(() => fresh.travel?.nextRows && find(observer, fresh.id), "new character can travel after entry");
  const traveled = find(fresh);
  await until(() => !freshPeer.names.has(fresh.id), "departed names leave the nearby table");
  assert.equal(observer.names.get(fresh.id), "新角色");
  assert.deepEqual([traveled.x, traveled.z], [fresh.travel.x, fresh.travel.z]);
  assert.notDeepEqual([traveled.x, traveled.z], [0, 0]);
  fresh.socket.close();
  await until(() => !find(observer, fresh.id), "traveled character leaves the world");
  const restored = await connect(wsUrl, undefined, await playTicket(newcomerSession), 14);
  assert.deepEqual(find(restored), traveled);
  assert.equal(restored.names.get(restored.id), "新角色");
  await birthProfile(newcomerSession);
  await testCombat(freshPeer, restored, (await birthProfile(otherSession)).stats.max_sp_centi, (await birthProfile(newcomerSession)).stats.max_sp_centi);
  console.log("Account flow verified, including fixed first spawn, concurrent creation, travel and save compatibility.");
} finally {
  for (const socket of sockets) socket.close();
}

async function testCombat(first, second, firstSP, secondSP) {
  for (const player of [first, second]) {
    player.socket.send(Uint8Array.of(17, 2));
    await until(() => player.combatConfig, "combat protocol capability");
    player.socket.send(Uint8Array.of(17, 3, 1, 0, 1));
    await until(() => player.castReply?.id === 1, "safe zone cast is answered");
    assert.equal(player.castReply.status, 1);
    assert.equal(player.combat, undefined);
    player.socket.send(Uint8Array.of(9, 51, 0, 6));
    await until(() => player.combat, "meadow enters combat");
    assert.equal(player.combat.sp, player === first ? firstSP : secondSP);
    assert.ok(player.combat.soulBeastAttributes?.id, "meadow exposes the generated soul beast instance");
  }
  assert.deepEqual(first.combatConfig, second.combatConfig);
  first.socket.send(Uint8Array.of(17, 3, 2, 0, 1));
  await until(() => first.castReply?.id === 2 && first.combat.warning, "wind skill hits and starts a telegraph");
  assert.equal(first.castReply.status, 0);
  const remaining = first.combat.beastHP;
  assert.ok(remaining < first.combat.beastMaxHP && first.combat.sp < firstSP);
  assert.equal(first.combat.hit & 1, 1);
  await until(() => second.combat.beastHP === remaining, "both clients see the same beast HP");
  first.socket.send(Uint8Array.of(17, 3, 2, 0, 1));
  await until(() => first.castReply?.status === 7, "repeated cast is rejected");
  first.socket.send(Uint8Array.of(9, 52, 0, 0));
  await until(() => first.combat === null, "leaving the meadow clears combat HUD state");
  assert.equal(second.combat.beastHP, remaining);
}
