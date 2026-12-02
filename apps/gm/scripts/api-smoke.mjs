import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";

const gmOrigin = "http://127.0.0.1:7790";
const gameOrigin = "http://127.0.0.1:6677";
const credential = process.env.DOULUO_GM_TOKEN;
assert.match(credential, /^[a-f0-9]{64}$/);
const body = (value) => JSON.stringify(value);
const signal = () => AbortSignal.timeout(8000);

async function gm(path, status = 200, method = "GET", data, token = credential) {
  const response = await fetch(gmOrigin + "/api/gm" + path, {
    method,
    headers: {"Content-Type": "application/json", ...(token ? {Authorization: "Bearer " + token} : {})},
    body: body(data),
    signal: signal(),
  });
  const text = await response.text();
  assert.equal(response.status, status, path + " " + text);
  assert.equal(response.headers.get("cache-control"), "no-store");
  return JSON.parse(text);
}

async function game(path, status, payload, cookie) {
  const response = await fetch(gameOrigin + "/api/v1/" + path, {
    method: payload === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json", Origin: gameOrigin, "X-Douluo-Request": "1",
      ...(cookie ? {Cookie: cookie} : {}),
    },
    body: body(payload),
    signal: signal(),
  });
  const text = await response.text();
  assert.equal(response.status, status, path + " " + text);
  return status === 204 ? response.headers.get("set-cookie").split(";")[0] : JSON.parse(text);
}

assert.equal((await fetch(gameOrigin + "/api/gm/overview", {signal: signal()})).status, 404);
assert.equal((await fetch("http://127.0.0.1:7788/api/gm/overview", {signal: signal()})).status, 404);
await gm("/overview", 401, "GET", undefined, "");
await gm("/overview", 401, "GET", undefined, "incorrect");
assert.equal((await gm("/overview")).operator, "ci-gm");
assert.match(await (await fetch(gmOrigin + "/", {signal: signal()})).text(), /GM 工作台/);

const baseline = await gm("/awakening");
assert.equal(baseline.config.souls.length, 22);
const config = structuredClone(baseline.config);
const soul = {...config.souls[0], id: "ci_only_soul", name: "回归武魂", weight: 1, affinity_bps: 10450, experience_multiplier_bps: 9600};
config.souls = [soul];
Object.assign(config.probabilities, {
  forms: [10000, 0, 0], qualities: [0, 10000, 0, 0, 0],
  innate: [10000, 0, 0, 0, 0, 0, 0, 0, 0, 0], mutations: [10000, 0, 0],
  twin: 10000, divine_breakthrough: 0,
});
const publish = (revision, config, status = 200) => gm("/awakening", status, "PUT", {revision, config, reason: "CI 觉醒概率验证"});
await publish(baseline.revision, {...config, souls: []}, 422);
await publish(baseline.revision, {...config, probabilities: {...config.probabilities, forms: [9999, 0, 0]}}, 422);
const applied = await publish(baseline.revision, config);
assert.equal(applied.revision, baseline.revision + 1);
await publish(baseline.revision, config, 409);
const login = "gmcheck_" + randomBytes(5).toString("hex");
const cookie = await game("auth/register", 204, {login, password: randomBytes(18).toString("hex")});
const name = "GM 回归角色";
const character = await game("characters", 200, {name}, cookie);
const player = "/players/" + character.id;
assert.equal((await gm("/players?q=" + encodeURIComponent(name) + "&filter=pending")).total, 1);
assert.equal((await gm(player)).awakened, false);
const awakened = await game("characters/awaken", 200, {}, cookie);
assert.equal(awakened.level, 1);
assert.equal(awakened.martial_souls.length, 2);
assert.ok(awakened.martial_souls.every((entry) => entry.soul_id === soul.id &&
  entry.affinity_bps === soul.affinity_bps && entry.experience_multiplier_bps === soul.experience_multiplier_bps));
assert.equal((await gm(player)).rules_version, applied.revision);
await publish(applied.revision, baseline.config);
assert.deepEqual((await game("characters/awaken", 200, {}, cookie)).martial_souls, awakened.martial_souls);
assert.equal((await gm("/players?filter=awake&q=" + character.id)).total, 1);

const note = {revision: 0, note: "工单回访", reason: "CI 玩家备注"};
const first = await gm(player + "/note", 200, "PUT", note);
await gm(player + "/note", 409, "PUT", note);
assert.equal((await gm(player)).note, note.note);
await gm(player + "/note", 200, "PUT", {...note, revision: first.revision, note: ""});
assert.equal((await gm(player)).note, "");

const xp = {amount: 50, request_id: randomBytes(16).toString("hex"), reason: "CI 幂等经验发放"};
const grants = await Promise.all([1, 2].map(() => gm(player + "/experience", 200, "POST", xp)));
assert.deepEqual(grants[0], grants[1]);
assert.equal((await gm(player)).xp, 50);
const xpAudit = await gm("/audit?q=" + encodeURIComponent(xp.reason));
assert.equal(xpAudit.total, 1);
assert.equal((await gm("/audit/" + xpAudit.rows[0].id)).resulting.requested, 50);

for (const kind of ["skill", "beast", "item", "quest", "ring", "bone"]) {
  const list = "/catalog/" + kind;
  const path = list + "/regression";
  const content = {name: "回归内容", category: "测试", level: 2, description: ""};
  const input = {revision: 0, content, reason: "CI 目录增删改查"};
  const created = await gm(path, 200, "PUT", input);
  await gm(path, 409, "PUT", input);
  assert.equal((await gm(list + "?q=" + encodeURIComponent(content.name))).total, 1);
  const updated = await gm(path, 200, "PUT", {...input, revision: created.revision, content: {...content, level: 3}});
  assert.equal(updated.content.level, 3);
  await gm(path, 409, "DELETE", {revision: created.revision, reason: input.reason});
  await gm(path, 200, "DELETE", {revision: updated.revision, reason: input.reason});
  assert.equal((await gm(list)).total, 0);
}
console.log("GM API verified against PostgreSQL and live character awakening.");
