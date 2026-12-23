// Maintain the physical Android check runs on a PR head (`CHECKS` in android-replay-evidence.mjs: #475, #516). Runs only in trusted workflows from `develop`:
// `route` (android-replay-route.yml) marks the head as exempt or waiting; `publish` (android-replay-publish.yml) records a replay
// attested by an operator with `pnpm android:pr`. Neither reads PR content other than as API data, and both re-read
// the PR right before writing so an event for a stale head never touches the current one.
//
// `route` also carries a measurement over from the previous head when the new commits cannot change what the playground
// builds: `develop` is strict, so every branch update moves the head.
//
// State lives in the check run's external_id: `exempt`, `waiting` or `measured:<measuredAt>`. A new state creates a
// new check run (the latest run of a name is the one GitHub evaluates); a measurement is only replaced by a newer one.
import { fileURLToPath } from "node:url";
import { CHECKS, outcomeOf, parseEnvelope, report } from "./android-replay-evidence.mjs";
import { COMPARED, classifyAndroidReplay, parseCompared, sameForPlayground } from "./android-replay-route.mjs";

const MEASURED = "measured:";

const safe = (text) => String(text).replace(/[^\w ./@+:-]/g, "?").slice(0, 200);

export function routeCheck(existing, decision, pr, headSha, check) {
  const externalId = decision.required ? "waiting" : "exempt";
  if (existing?.external_id?.startsWith(MEASURED) || existing?.external_id === externalId) return null;
  const reason = safe(decision.reason);
  const base = { name: CHECKS[check].name, head_sha: headSha, external_id: externalId };
  if (!decision.required) {
    return { ...base, status: "completed", conclusion: "success", output: { title: `Not required: ${reason}`, summary: `${reason}. A voluntary replay may still be published with \`pnpm android:pr ${pr}\`.` } };
  }
  return {
    ...base,
    status: "queued",
    output: {
      title: "Waiting for an Android replay",
      summary: [
        `Physical replay required: ${reason}.`,
        `With a validated Android phone connected, run \`pnpm android:pr ${pr}\` from an up-to-date, clean \`develop\` checkout after reviewing the diff.`,
        "See docs/genre-tree-view/phone-replays.md.",
      ].join("\n\n"),
    },
  };
}

/** The measurement of the App on `before`, as a check of `headSha`; null when `previous` holds no measurement. */
export function carriedCheck(previous, before, headSha, check) {
  if (!previous?.external_id?.startsWith(MEASURED) || !["success", "failure"].includes(previous.conclusion)) return null;
  return {
    name: CHECKS[check].name, head_sha: headSha, external_id: previous.external_id,
    status: "completed", conclusion: previous.conclusion, completed_at: previous.completed_at,
    output: { title: previous.output.title, summary: `Carried over from ${before.slice(0, 12)}: the commits since cannot change what the playground builds.\n\n${previous.output.summary}` },
  };
}

/** True when `head` only adds to `before`, and nothing the playground builds differs between them. */
export const carries = (decision, before) => decision.mergeBase === before && !decision.required;

export function publishCheck(existing, envelope, outcome) {
  const { conclusion, title, summary } = report(envelope, outcome);
  const id = existing?.external_id ?? "";
  if (id.startsWith(MEASURED) && Date.parse(id.slice(MEASURED.length)) >= Date.parse(envelope.measuredAt)) return null;
  return {
    name: CHECKS[envelope.check].name, head_sha: envelope.headSha, external_id: MEASURED + envelope.measuredAt,
    status: "completed", conclusion, completed_at: new Date().toISOString(), output: { title, summary },
  };
}

function need(name) {
  const value = process.env[name];
  if (!value) throw new Error(`missing ${name}`);
  return value;
}

async function api(method, path, body) {
  const res = await fetch(`https://api.github.com/repos/${need("GITHUB_REPOSITORY")}${path}`, {
    method,
    headers: { authorization: `Bearer ${need("ANDROID_REPLAY_TOKEN")}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28" },
    body: body && JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return res.json();
}

async function latestCheck(sha, name) {
  const query = new URLSearchParams({ check_name: name, filter: "latest", app_id: need("ANDROID_REPLAY_APP_ID") });
  const { check_runs: runs } = await api("GET", `/commits/${sha}/check-runs?${query}`);
  return runs.sort((a, b) => b.id - a.id)[0] ?? null;
}

/** The PR, if it is still open against develop with this exact head. */
async function currentPr(pr, sha) {
  const data = await api("GET", `/pulls/${pr}`);
  return data.state === "open" && data.base.ref === "develop" && data.head.sha === sha ? data : null;
}

const STATUS = { added: "A", copied: "A", modified: "M", removed: "D", changed: "T" };

/** Compare-API files as `[status, path]` entries, as `git diff --no-renames --name-status` would list them. */
export function entriesFromCompare(files) {
  const entries = [];
  for (const file of files) {
    if (file.status === "renamed") entries.push(["D", file.previous_filename], ["A", file.filename]);
    else entries.push([STATUS[file.status] ?? "?", file.filename]);
  }
  return entries;
}

// The PR is read through the API as data: nothing from it is fetched into, or executed in, this privileged workflow.
async function decide(baseSha, headSha) {
  const files = [];
  let mergeBase;
  for (let page = 1; ; page++) {
    const data = await api("GET", `/compare/${baseSha}...${headSha}?per_page=100&page=${page}`);
    mergeBase = data.merge_base_commit.sha;
    files.push(...data.files);
    if (data.files.length < 100) break;
    if (page === 3) break;
  }
  // The compare API silently truncates long file lists, so a list this long cannot prove a PR is documentation only.
  if (files.length >= 300) return { required: true, reason: "diff too large to classify", mergeBase };
  const entries = entriesFromCompare(files);
  const raw = async (path, ref) => {
    const res = await fetch(`https://api.github.com/repos/${need("GITHUB_REPOSITORY")}/contents/${encodeURI(path)}?ref=${ref}`, {
      headers: { authorization: `Bearer ${need("ANDROID_REPLAY_TOKEN")}`, accept: "application/vnd.github.raw+json", "x-github-api-version": "2022-11-28" },
    });
    if (!res.ok) throw new Error(`GET contents ${path}@${ref}: ${res.status}`);
    return res.text();
  };
  const verified = new Set();
  for (const [status, path] of entries) {
    if (status !== "M" || !COMPARED.includes(path)) continue;
    const read = async (ref) => parseCompared(path, await raw(path, ref));
    if (sameForPlayground(path, await read(mergeBase), await read(headSha))) verified.add(path);
  }
  return { ...classifyAndroidReplay(entries, verified), mergeBase };
}

/** The measured check to copy from `before` for one name, or null. Any API error leaves the head waiting. */
async function carry(before, headSha, check) {
  try {
    if (!carries(await decide(before, headSha), before)) return null;
    return carriedCheck(await latestCheck(before, CHECKS[check].name), before, headSha, check);
  } catch (error) {
    console.error(`${CHECKS[check].name}: cannot carry the measurement of ${before.slice(0, 12)}: ${error.message}`);
    return null;
  }
}

async function route() {
  const pr = Number(need("PR_NUMBER"));
  const headSha = need("HEAD_SHA");
  const decision = await decide(need("BASE_SHA"), headSha);
  // Only a `synchronize` event has a previous head.
  const before = process.env.BEFORE_SHA;
  console.log(`Android replay route: ${decision.required ? "required" : "not required"} (${decision.reason})`);
  if (!(await currentPr(pr, headSha))) return console.log("PR closed, retargeted or moved on; a newer event owns the check");
  for (const check of Object.keys(CHECKS)) {
    const name = CHECKS[check].name;
    const existing = await latestCheck(headSha, name);
    const carried = before && !existing?.external_id?.startsWith(MEASURED) ? await carry(before, headSha, check) : null;
    const payload = carried ?? routeCheck(existing, decision, pr, headSha, check);
    if (!payload) console.log(`${name}: already up to date`);
    else await api("POST", "/check-runs", payload);
  }
}

async function publish() {
  const operators = need("ANDROID_REPLAY_OPERATORS").split(",").map((s) => s.trim()).filter(Boolean);
  if (!operators.includes(need("ACTOR"))) throw new Error(`${need("ACTOR")} is not an Android replay operator`);
  const pr = need("PR_NUMBER");
  if (!/^[1-9]\d{0,6}$/.test(pr)) throw new Error("invalid PR number");
  const envelope = parseEnvelope(need("EVIDENCE"));
  if (envelope.headSha !== need("HEAD_SHA")) throw new Error("evidence is for another commit");
  if (Date.parse(envelope.measuredAt) > Date.now() + 5 * 60 * 1000) throw new Error("measuredAt is in the future; check the operator machine clock");
  const { outcome, reason } = outcomeOf(envelope);
  if (outcome === "invalid") throw new Error(`invalid replay: ${reason}`);
  if (!(await currentPr(pr, envelope.headSha))) throw new Error("PR is not open against develop at this head; replay the current head");
  const payload = publishCheck(await latestCheck(envelope.headSha, CHECKS[envelope.check].name), envelope, outcome);
  if (!payload) return console.log("a measurement at least as recent is already recorded");
  await api("POST", "/check-runs", payload);
  console.log(`published ${outcome} for ${envelope.headSha}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const command = { route, publish }[process.argv[2]];
  if (!command) throw new Error("usage: android-replay-check.mjs route|publish");
  await command();
}
