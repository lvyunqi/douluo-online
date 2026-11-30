import assert from "node:assert/strict";
import test from "node:test";
import { ResourceCache, ResourceScope, SceneSlot, startFixedLoop } from "@game-engine/web";
import type { FrameSource } from "@game-engine/web";

test("frame loop bounds catch-up, skips hidden time and detaches when stopped", () => {
  let id = 0;
  let hidden = false;
  let visibility: (() => void) | undefined;
  const pending = new Map<number, (nowMs: number) => void>();
  const source: FrameSource = {
    request(callback) {
      pending.set(++id, callback);
      return id;
    },
    cancel: (key) => { pending.delete(key); },
    hidden: () => hidden,
    subscribeVisibility(callback) {
      visibility = callback;
      return () => { visibility = undefined; };
    },
  };
  function display(nowMs: number) {
    assert.equal(pending.size, 1);
    const [[key, callback]] = [...pending];
    pending.delete(key);
    callback(nowMs);
  }
  let ticks = 0;
  const rendered: number[][] = [];
  const stop = startFixedLoop({
    stepMs: 10,
    maxStepsPerFrame: 3,
    step() { ticks++; },
    render: (...record) => rendered.push(record),
  }, source);
  display(0);
  display(15);
  assert.deepEqual(rendered.at(-1), [15, 15, 0.5, 0]);
  display(100);
  assert.equal(ticks, 4);
  assert.deepEqual(rendered.at(-1), [100, 85, 0, 6]);
  hidden = true;
  visibility!();
  assert.equal(pending.size, 0);
  hidden = false;
  visibility!();
  display(10_000);
  assert.deepEqual(rendered.at(-1), [10_000, 0, 0, 0]);
  assert.equal(ticks, 4);
  stop();
  stop();
  assert.equal(visibility, undefined);
  assert.equal(pending.size, 0);
});

test("resource cache coalesces requests and permits retry after a failed load", async () => {
  let calls = 0;
  const cache = new ResourceCache((key: string) => {
    if (++calls === 1) throw Error("unavailable");
    return { key };
  });
  const initial = cache.get("map");
  assert.equal(cache.get("map"), initial);
  await assert.rejects(initial, /unavailable/);
  const next = await cache.get("map");
  assert.equal(await cache.get("map"), next);
  assert.equal(calls, 2);
  cache.clear();
  assert.notEqual(await cache.get("map"), next);
  assert.equal(calls, 3);
});

test("clearing an in-flight cache entry leaves newer requests intact", async () => {
  const jobs: Array<(error: Error) => void> = [];
  const cache = new ResourceCache(() => new Promise((_, reject) => jobs.push(reject)));
  const previous = cache.get("scene");
  const rejected = assert.rejects(previous, /stale/);
  cache.clear();
  const current = cache.get("scene");
  await Promise.resolve();
  jobs[0](Error("stale"));
  await rejected;
  assert.equal(cache.get("scene"), current);
  jobs[1](Error("current"));
  await assert.rejects(current, /current/);
});

test("scene slot releases the old scope and rolls back an incomplete scene", () => {
  const trace: string[] = [];
  const scenes = new SceneSlot<number>();
  assert.equal(scenes.enter(0, (scope) => {
    scope.own({ dispose: () => trace.push("geometry") });
    scope.defer(() => trace.push("view"));
  }), true);
  assert.equal(scenes.enter(0, () => assert.fail("mounted the same scene twice")), false);
  assert.throws(() => scenes.enter(1, (scope) => {
    scope.defer(() => trace.push("incomplete"));
    throw Error("mount failed");
  }), /mount failed/);
  assert.equal(scenes.key, undefined);
  assert.deepEqual(trace, ["view", "geometry", "incomplete"]);
  scenes.enter(2, (scope) => scope.defer(() => trace.push("next")));
  scenes.clear();
  scenes.clear();
  assert.equal(trace.at(-1), "next");
});

test("scope releases remaining resources when a disposer throws", () => {
  const scope = new ResourceScope();
  let released = false;
  scope.defer(() => { released = true; });
  scope.defer(() => { throw Error("unmount failed"); });
  assert.throws(() => scope.dispose(), AggregateError);
  scope.dispose();
  assert.equal(released, true);
});
