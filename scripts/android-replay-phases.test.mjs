import assert from "node:assert/strict";
import { test } from "node:test";
import { createPhaseTimer } from "./android-replay-phases.mjs";

// A manual clock: each phase advances it, so recorded durations are exact.
function manualClock() {
  let at = 0;
  return { now: () => at, advance: (ms) => { at += ms; } };
}

test("phases are recorded in order with their durations and status", async () => {
  const clock = manualClock();
  const timer = createPhaseTimer({ now: clock.now, budgetMs: 1000 });
  await timer.run("navigation", async () => clock.advance(30), { timeoutMs: 500 });
  await timer.run("tab", async () => clock.advance(70), { timeoutMs: 500 });
  assert.deepEqual(timer.report(), [
    { name: "navigation", ms: 30, status: "ok" },
    { name: "tab", ms: 70, status: "ok" },
  ]);
});

test("a phase past its deadline rejects naming it and is reported as timeout", async () => {
  const timer = createPhaseTimer({ budgetMs: 1000 });
  await assert.rejects(
    timer.run("readiness", () => new Promise(() => {}), { timeoutMs: 20 }),
    { message: "Android replay phase readiness timed out after 20 ms" },
  );
  assert.equal(timer.report()[0].status, "timeout");
});

test("a failing phase is recorded as error and its error is rethrown", async () => {
  const timer = createPhaseTimer({ budgetMs: 1000 });
  const failure = new Error("CDP connect refused");
  await assert.rejects(timer.run("cdp", async () => { throw failure; }, { timeoutMs: 500 }), failure);
  const [record] = timer.report();
  assert.equal(record.name, "cdp");
  assert.equal(record.status, "error");
});

test("the caller's cleanup runs after a phase times out", async () => {
  const timer = createPhaseTimer({ budgetMs: 1000 });
  let closed = false;
  await assert.rejects(async () => {
    try {
      await timer.run("trace", () => new Promise(() => {}), { timeoutMs: 20 });
    } finally {
      closed = true;
    }
  }, /trace timed out/);
  assert.equal(closed, true);
});

test("a phase started with no budget left fails without running its work", async () => {
  const timer = createPhaseTimer({ budgetMs: 1000 });
  let ran = false;
  await assert.rejects(timer.run("trace", async () => { ran = true; }, { timeoutMs: -300 }), /no time budget left \(-300 ms\)/);
  assert.equal(ran, false);
  assert.equal(timer.report()[0].status, "timeout");
});

test("remaining budget shrinks with the time spent in phases", async () => {
  const clock = manualClock();
  const timer = createPhaseTimer({ now: clock.now, budgetMs: 1000 });
  await timer.run("readiness", async () => clock.advance(250), { timeoutMs: 500 });
  assert.equal(timer.remainingMs(), 750);
});

test("the summary reports elapsed time and the time spent outside phases", async () => {
  const clock = manualClock();
  const timer = createPhaseTimer({ now: clock.now, budgetMs: 1000 });
  await timer.run("navigation", async () => clock.advance(30), { timeoutMs: 500 });
  clock.advance(50); // an await outside any phase
  await timer.run("tab", async () => clock.advance(70), { timeoutMs: 500 });
  assert.deepEqual(timer.summary(), {
    elapsedMs: 150,
    untimedMs: 50,
    phases: [
      { name: "navigation", ms: 30, status: "ok" },
      { name: "tab", ms: 70, status: "ok" },
    ],
  });
});

test("freezing the timer keeps cleanup time out of the summary", async () => {
  const clock = manualClock();
  const timer = createPhaseTimer({ now: clock.now, budgetMs: 1000 });
  await timer.run("trace", async () => clock.advance(40), { timeoutMs: 500 });
  timer.freeze();
  clock.advance(500); // cleanup
  assert.equal(timer.summary().elapsedMs, 40);
  assert.equal(timer.summary().untimedMs, 0);
});
