import assert from "node:assert/strict";
import { mkdtempSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { acquireTunnels } from "./android-replay-tunnels.mjs";

// A fake adb with the same mapping semantics as the real one: no-rebind refuses an existing mapping.
function fakeAdb({ failAdd = null, beforeAdd = null } = {}) {
  const reverse = new Map();
  const forward = new Map();
  const adb = (...args) => {
    const [kind, ...rest] = args;
    const table = kind === "reverse" ? reverse : forward;
    if (rest[0] === "--list") {
      return [...table].map(([a, b]) => (kind === "reverse" ? `UsbFFS ${a} ${b}` : `SERIAL ${a} ${b}`)).join("\n");
    }
    if (rest[0] === "--remove") {
      if (!table.delete(rest[1])) throw new Error(`no such ${kind} mapping`);
      return "";
    }
    if (rest[0] === "--no-rebind") {
      const [key, value] = [rest[1], rest[2]];
      beforeAdd?.(kind, table);
      if (failAdd === kind) throw new Error(`adb ${kind}: injected failure`);
      if (table.has(key)) throw new Error(`adb ${kind}: cannot rebind existing socket`);
      table.set(key, value);
      return "";
    }
    throw new Error(`unexpected adb args: ${args.join(" ")}`);
  };
  // Keys: reverse by device remote, forward by host local; values: the other side.
  return { adb, reverse, forward };
}

const dir = mkdtempSync(join(tmpdir(), "android-replay-tunnels-test-"));
const statePath = join(dir, "state.json");
const deadPid = 999999;
const never = () => false;

test.after(() => rmSync(dir, { recursive: true, force: true }));

test("acquire then release leaves the phone clean and removes the record", () => {
  const { adb, reverse, forward } = fakeAdb();
  const tunnels = acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never });
  assert.equal(reverse.get("tcp:4174"), "tcp:4174");
  assert.equal(forward.get("tcp:9334"), "localabstract:chrome_devtools_remote");
  assert.ok(existsSync(statePath));
  tunnels.release();
  assert.equal(reverse.size + forward.size, 0);
  assert.equal(existsSync(statePath), false);
});

test("reclaims only mappings recorded by a dead replay", () => {
  const { adb, reverse, forward } = fakeAdb();
  // A killed worker left its mappings and record behind (#530).
  reverse.set("tcp:4174", "tcp:4174");
  forward.set("tcp:9334", "localabstract:chrome_devtools_remote");
  writeFileSync(statePath, JSON.stringify({ pid: deadPid, tunnels: [{ kind: "reverse", local: "tcp:4174", remote: "tcp:4174" }, { kind: "forward", local: "tcp:9334", remote: "localabstract:chrome_devtools_remote" }] }));
  const tunnels = acquireTunnels({ adb, statePath, pid: process.pid, isAlive: (pid) => pid !== deadPid });
  assert.equal(reverse.size + forward.size, 2);
  tunnels.release();
  assert.equal(reverse.size + forward.size, 0);
});

test("refuses a mapping no replay recorded, and leaves it untouched", () => {
  const { adb, reverse } = fakeAdb();
  reverse.set("tcp:4174", "tcp:4174");
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never }), /already mapped on the phone/);
  assert.equal(reverse.get("tcp:4174"), "tcp:4174");
  assert.equal(existsSync(statePath), false);
});

test("a foreign mapping that appears before the add is not unwound", () => {
  // Another session maps the DevTools port between our check and our add (#533 review).
  const { adb, reverse, forward } = fakeAdb({
    beforeAdd: (kind, table) => {
      if (kind === "forward") table.set("tcp:9334", "localabstract:chrome_devtools_remote");
    },
  });
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never }), /cannot rebind/);
  assert.equal(reverse.size, 0);
  assert.equal(forward.get("tcp:9334"), "localabstract:chrome_devtools_remote");
  assert.equal(existsSync(statePath), false);
  forward.clear();
});

test("an unreadable record stops the run and names the file", () => {
  const { adb, reverse, forward } = fakeAdb();
  writeFileSync(statePath, "{\"pid\": 12");
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never }), /is unreadable/);
  assert.equal(reverse.size + forward.size, 0);
  rmSync(statePath, { force: true });
});

test("stops while another live replay owns the tunnels", () => {
  const { adb, reverse } = fakeAdb();
  writeFileSync(statePath, JSON.stringify({ pid: 4242, tunnels: [] }));
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: (pid) => pid === 4242 }), /another replay \(pid 4242\)/);
  assert.equal(reverse.size, 0);
  rmSync(statePath, { force: true });
});

test("a failed forward unwinds the reverse it already added", () => {
  const { adb, reverse, forward } = fakeAdb({ failAdd: "forward" });
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never }), /injected failure/);
  assert.equal(reverse.size + forward.size, 0);
  assert.equal(existsSync(statePath), false);
});

test("keeps the record when cleanup fails, so the next run can retry", () => {
  const { adb, reverse, forward } = fakeAdb();
  let offline = false;
  const flaky = (...args) => {
    if (offline && args[1] === "--remove") throw new Error("device offline");
    return adb(...args);
  };
  const tunnels = acquireTunnels({ adb: flaky, statePath, pid: process.pid, isAlive: never });
  offline = true;
  assert.throws(() => tunnels.release(), AggregateError);
  assert.equal(reverse.size + forward.size, 2);
  assert.ok(existsSync(statePath));
  offline = false;
  acquireTunnels({ adb: flaky, statePath, pid: process.pid, isAlive: (pid) => pid !== process.pid }).release();
  assert.equal(reverse.size + forward.size, 0);
});

test("reclaims a record left by this process after a failed release", () => {
  const { adb, reverse, forward } = fakeAdb();
  reverse.set("tcp:4174", "tcp:4174");
  writeFileSync(statePath, JSON.stringify({ pid: process.pid, tunnels: [{ kind: "reverse", local: "tcp:4174", remote: "tcp:4174" }] }));
  acquireTunnels({ adb, statePath, pid: process.pid, isAlive: () => true }).release();
  assert.equal(reverse.size + forward.size, 0);
  assert.equal(existsSync(statePath), false);
});

test("a record without its tunnels list is reported as unreadable", () => {
  const { adb } = fakeAdb();
  writeFileSync(statePath, JSON.stringify({ pid: deadPid }));
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never }), /is unreadable/);
  rmSync(statePath, { force: true });
});

test("a record naming a tunnel outside the replay's set is refused, not unmapped", () => {
  const { adb, forward } = fakeAdb();
  forward.set("tcp:5555", "tcp:5555");
  writeFileSync(statePath, JSON.stringify({ pid: deadPid, tunnels: [{ kind: "forward", local: "tcp:5555", remote: "tcp:5555" }] }));
  assert.throws(() => acquireTunnels({ adb, statePath, pid: process.pid, isAlive: never }), /is unreadable/);
  assert.equal(forward.get("tcp:5555"), "tcp:5555");
  rmSync(statePath, { force: true });
});
