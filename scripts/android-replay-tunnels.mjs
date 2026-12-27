// Owns the ADB tunnels a physical replay opens on the phone (#532). The replay claims a record file exclusively, notes
// each mapping before adding it and confirms it afterwards. A run whose worker was killed leaves its record behind, and
// the next run reclaims only the mappings that record names, once its process is gone. Mappings not recorded by a
// replay are never removed: a conflict stops the run instead.
import { linkSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";

// `forward LOCAL REMOTE` and `reverse REMOTE LOCAL` take their arguments in opposite order: both are stored as local/remote.
export const TUNNELS = [
  { kind: "reverse", local: "tcp:4174", remote: "tcp:4174" },
  { kind: "forward", local: "tcp:9334", remote: "localabstract:chrome_devtools_remote" },
];

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

function listed(adb, tunnel) {
  return adb(tunnel.kind, "--list")
    .split("\n")
    .filter(Boolean)
    .map((line) => line.trim().split(/\s+/))
    .some((fields) => (tunnel.kind === "reverse" ? fields[1] === tunnel.remote && fields[2] === tunnel.local : fields[1] === tunnel.local && fields[2] === tunnel.remote));
}

const add = (adb, tunnel) =>
  tunnel.kind === "reverse" ? adb("reverse", "--no-rebind", tunnel.remote, tunnel.local) : adb("forward", "--no-rebind", tunnel.local, tunnel.remote);

const remove = (adb, tunnel) => (tunnel.kind === "reverse" ? adb("reverse", "--remove", tunnel.remote) : adb("forward", "--remove", tunnel.local));

// Removes the given mappings still present, newest first; returns the errors so the caller keeps the record for a retry.
function unwind(adb, tunnels) {
  const errors = [];
  for (const tunnel of [...tunnels].reverse()) {
    try {
      if (listed(adb, tunnel)) remove(adb, tunnel);
    } catch (error) {
      errors.push(error);
    }
  }
  return errors;
}

// Writes via a temporary file and a rename, so a kill mid-write never leaves a truncated record.
function save(statePath, record) {
  writeFileSync(`${statePath}.tmp`, JSON.stringify(record));
  renameSync(`${statePath}.tmp`, statePath);
}

function readOwner(statePath) {
  const unreadable = () => new Error(`replay record ${statePath} is unreadable; check the phone (adb reverse --list, adb forward --list), remove the record and rerun`);
  let owner;
  try {
    owner = JSON.parse(readFileSync(statePath, "utf8"));
  } catch {
    throw unreadable();
  }
  const known = (t) => TUNNELS.some((k) => k.kind === t?.kind && k.local === t.local && k.remote === t.remote);
  if (!Number.isInteger(owner?.pid) || !Array.isArray(owner.tunnels) || !owner.tunnels.every(known)) throw unreadable();
  return owner;
}

// Creates the record only if none exists (link fails with EEXIST otherwise). A dead owner's record is taken over by
// renaming it away, so of two runs reclaiming it only one can proceed; its tunnels are unwound only then.
function claim(adb, statePath, pid, isAlive) {
  const stale = `${statePath}.${pid}.stale`;
  for (let attempt = 0; attempt < 2; attempt++) {
    const tmp = `${statePath}.${pid}.claim`;
    writeFileSync(tmp, JSON.stringify({ pid, tunnels: [] }));
    try {
      linkSync(tmp, statePath);
      return;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    } finally {
      rmSync(tmp, { force: true });
    }
    const owner = readOwner(statePath);
    // A record of this process is a failed release of an earlier replay in the same worker: nothing else is using it.
    if (owner.pid !== pid && isAlive(owner.pid)) throw new Error(`another replay (pid ${owner.pid}) holds the phone tunnels; wait for it to finish`);
    try {
      renameSync(statePath, stale);
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    // A record that reappeared meanwhile belongs to another run: keep the taken one on disk and say where it is.
    const restore = () => {
      try {
        linkSync(stale, statePath);
      } catch (error) {
        if (error.code === "EEXIST") throw new Error(`replay record ${statePath} was rewritten during reclaim; the reclaimed record is kept at ${stale}`);
        throw error;
      }
      rmSync(stale, { force: true });
    };
    const taken = readOwner(stale);
    if (taken.pid !== owner.pid) {
      restore();
      throw new Error(`replay record ${statePath} changed while being reclaimed; rerun`);
    }
    const errors = unwind(adb, taken.tunnels);
    if (errors.length) {
      restore();
      throw new AggregateError(errors, `could not reclaim the tunnels of replay pid ${owner.pid}; record kept in ${statePath}`);
    }
    rmSync(stale, { force: true });
  }
  throw new Error(`could not claim the replay record ${statePath}; another replay may be starting`);
}

export function acquireTunnels({ adb, statePath, pid = process.pid, isAlive = alive }) {
  claim(adb, statePath, pid, isAlive);

  const acquired = [];
  let pending = null;
  const record = () => save(statePath, { pid, tunnels: pending ? [...acquired, pending] : acquired });
  try {
    for (const tunnel of TUNNELS) {
      if (listed(adb, tunnel)) {
        throw new Error(`${tunnel.kind} ${tunnel.local} is already mapped on the phone and was not opened by a replay; remove it manually if stale`);
      }
      // Noted before the add so a crash in between still leaves the mapping on record. A crash there can also leave a
      // reclaim unable to tell a mapping another session made in that window; reclaim is not a guarantee against that.
      pending = tunnel;
      record();
      add(adb, tunnel);
      acquired.push(tunnel);
      pending = null;
      record();
    }
  } catch (error) {
    // A pending tunnel whose add failed is not ours: only confirmed acquisitions are unwound.
    pending = null;
    const errors = unwind(adb, acquired);
    if (errors.length) {
      record();
      throw new AggregateError([error, ...errors], `replay tunnel setup failed and cleanup failed; record kept in ${statePath}`);
    }
    rmSync(statePath, { force: true });
    throw error;
  }

  return {
    release() {
      const errors = unwind(adb, acquired);
      if (errors.length) throw new AggregateError(errors, `replay tunnel cleanup failed; record kept in ${statePath}`);
      rmSync(statePath, { force: true });
    },
  };
}
