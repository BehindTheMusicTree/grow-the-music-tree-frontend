// Times the named phases of a physical Android replay, so a stall is reported against the phase that caused it.
// A phase that exceeds its deadline rejects with its name; the phase's own work is abandoned, and the caller's
// cleanup (closing the tab, the browser and the tunnels) is what releases the phone.
export function createPhaseTimer({ now = () => performance.now(), budgetMs }) {
  const phases = [];
  const started = now();

  return {
    remainingMs: () => budgetMs - (now() - started),
    async run(name, fn, { timeoutMs }) {
      const record = { name, ms: 0, status: "ok" };
      phases.push(record);
      if (timeoutMs <= 0) {
        record.status = "timeout";
        throw new Error(`Android replay phase ${name} has no time budget left (${timeoutMs} ms)`);
      }
      const begin = now();
      let timer;
      const deadline = new Promise((_, reject) => {
        timer = setTimeout(() => {
          record.status = "timeout";
          reject(new Error(`Android replay phase ${name} timed out after ${timeoutMs} ms`));
        }, timeoutMs);
      });
      const work = Promise.resolve().then(fn);
      // An abandoned phase rejects once the caller closes its resources; its error is already reported by the deadline.
      work.catch(() => {});
      try {
        return await Promise.race([work, deadline]);
      } catch (error) {
        if (record.status === "ok") record.status = "error";
        throw error;
      } finally {
        clearTimeout(timer);
        record.ms = now() - begin;
      }
    },
    report: () => phases.map((phase) => ({ ...phase })),
  };
}
