/**
 * GigOS setup — the terminal door. No server needed.
 *
 *   npm run setup                       four questions: lane → top 10 earners + 3 trends → fit → rates
 *   npm run setup -- --market shopify   print a lane's top 10 and shared skills (add --json), write nothing
 *   npm run setup -- --refresh-market   re-fetch every lane's cached market
 *
 * Every answer is also a flag, so Claude Code (no keyboard) can run it with
 * the user's answers and never pick a trend, a weight or a floor itself:
 *   --lane <id|other:text> --trends a,b,c --weights skills=50,budget=25,...
 *   --cutoffs 75,50 --floor 30,1500 --off-lane logo,"data entry" --yes [--add] [--fetch]
 *   --key gk_…   save a GigOS Pro key (--key "" removes it)
 *   --answers answers.json (same keys: lane, trends, weights, cutoffs, floor, offLane)
 *
 * Exit codes: 0 saved · 1 bad input or validation · 2 Freelancer.com unreachable.
 */
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { DEFAULT_FIT, FIT_WEIGHT_KEYS, FIT_WEIGHT_LABELS, validateFit, type FitCutoffs, type FitSettings, type FitWeightKey, type FitWeights } from "../lib/fit";
import { LANES, laneDef, otherLane, resolveLane, type LaneDef } from "../lib/lanes";
import { resolvePlan } from "../lib/license";
import { fetchLiveGigs } from "../lib/live-gigs";
import { loadLocalEnv } from "../lib/load-env";
import { laneLimitError, saveKey } from "../lib/key-slot";
import { fetchMarket, MarketUnavailableError } from "../lib/market";
import { GATE_LINE, PLAN_NAME, proLive, unlockUrl } from "../lib/pro";
import { DEFAULT_PROFILE, laneFromPick, profileFile, readPreviousProfile, readProfile, upsertLane, validateProfile, writeProfile, type Floors, type Lane, type MarketSnapshot, type ProfileV2 } from "../lib/profile";
import { applyProfileToDb } from "../lib/profile-apply";

loadLocalEnv();

class ExitError extends Error {
  constructor(message: string, readonly code: number) {
    super(message);
  }
}
function fail(message: string, code = 1): never {
  throw new ExitError(message, code);
}

/* ---------- arguments ---------- */

const { values: flags } = (() => {
  try {
    return parseArgs({
      strict: true,
      allowPositionals: false,
      options: {
        lane: { type: "string" },
        trends: { type: "string" },
        weights: { type: "string" },
        cutoffs: { type: "string" },
        floor: { type: "string" },
        "off-lane": { type: "string" },
        answers: { type: "string" },
        yes: { type: "boolean", default: false },
        add: { type: "boolean", default: false },
        fetch: { type: "boolean", default: false },
        key: { type: "string" },
        market: { type: "string" },
        json: { type: "boolean", default: false },
        "refresh-market": { type: "boolean", default: false },
        profile: { type: "string" },
        help: { type: "boolean", default: false },
      },
    });
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    console.error("Run with --help for the options.");
    process.exit(1);
  }
})();

const HELP = `GigOS setup

  npm run setup                        ask the four questions
  npm run setup -- --market <lane>     show a lane's top 10 earners and shared skills (--json for JSON)
  npm run setup -- --refresh-market    re-fetch every lane's cached market

Answers as flags (for Claude Code or scripts):
  --lane <id|other:text>  --trends a,b,c  --weights skills=50,budget=25,competition=10,engagement=5,platform=10
  --cutoffs 75,50  --floor 30,1500  --off-lane logo,"data entry"  --answers file.json  --yes  --add  --fetch
  --profile <file>        write this file instead of gigos.profile.json (or GIGOS_PROFILE)
  --key gk_…              save a GigOS Pro key into .env.local and check it (--key "" removes it)

Lanes: ${LANES.map((l) => l.id).join(" · ")} · other:<your lane>
`;

const splitList = (s: string | undefined): string[] | undefined =>
  s === undefined ? undefined : s.split(",").map((x) => x.trim()).filter(Boolean);

const toNumber = (s: unknown, what: string): number => {
  const n = typeof s === "number" ? s : Number(String(s).trim());
  if (!Number.isFinite(n)) fail(`${what} must be a number, got "${s}"`);
  return n;
};

interface Answers {
  lane?: string;
  trends?: string[];
  weights?: Partial<FitWeights>;
  cutoffs?: Partial<FitCutoffs>;
  floor?: Floors;
  offLane?: string[];
}

function readAnswersFile(file: string): Answers {
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (err) {
    return fail(`Could not read ${file}: ${err instanceof Error ? err.message : String(err)}`);
  }
  const out: Answers = {};
  if (typeof raw.lane === "string") out.lane = raw.lane;
  if (Array.isArray(raw.trends)) out.trends = raw.trends.map(String);
  if (raw.weights && typeof raw.weights === "object") out.weights = raw.weights as Partial<FitWeights>;
  if (Array.isArray(raw.cutoffs)) out.cutoffs = { strong: toNumber(raw.cutoffs[0], "Strong"), stretch: toNumber(raw.cutoffs[1], "Stretch") };
  else if (raw.cutoffs && typeof raw.cutoffs === "object") out.cutoffs = raw.cutoffs as Partial<FitCutoffs>;
  if (Array.isArray(raw.floor)) out.floor = { hourlyUsd: toNumber(raw.floor[0], "Hourly floor"), fixedUsd: toNumber(raw.floor[1], "Fixed floor") };
  else if (raw.floor && typeof raw.floor === "object") out.floor = raw.floor as Floors;
  if (Array.isArray(raw.offLane)) out.offLane = raw.offLane.map(String);
  return out;
}

function parseWeights(s: string): Partial<FitWeights> {
  const out: Partial<FitWeights> = {};
  for (const part of s.split(",")) {
    const [k, v] = part.split("=").map((x) => x.trim());
    if (!FIT_WEIGHT_KEYS.includes(k as FitWeightKey)) fail(`Unknown weight "${k}". Weights: ${FIT_WEIGHT_KEYS.join(", ")}`);
    out[k as FitWeightKey] = toNumber(v, `Weight ${k}`);
  }
  return out;
}

function answersFromFlags(): Answers {
  const base = flags.answers ? readAnswersFile(flags.answers) : {};
  const a: Answers = { ...base };
  if (flags.lane) a.lane = flags.lane;
  if (flags.trends !== undefined) a.trends = splitList(flags.trends);
  if (flags.weights !== undefined) a.weights = parseWeights(flags.weights);
  if (flags.cutoffs !== undefined) {
    const [s, t] = splitList(flags.cutoffs) ?? [];
    a.cutoffs = { strong: toNumber(s, "Strong"), stretch: toNumber(t, "Stretch") };
  }
  if (flags.floor !== undefined) {
    const [h, f] = splitList(flags.floor) ?? [];
    a.floor = { hourlyUsd: toNumber(h, "Hourly floor"), fixedUsd: toNumber(f, "Fixed floor") };
  }
  if (flags["off-lane"] !== undefined) a.offLane = splitList(flags["off-lane"]);
  return a;
}

/* ---------- printing ---------- */

const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const money = (rate: number | null): string => (rate == null ? "—" : `$${rate}/h`);

function printMarket(def: LaneDef, snap: MarketSnapshot): void {
  console.log(`2/4  Top 10 earners in ${def.label}  (${snap.pool} profiles read, ranked by earnings score, 3+ jobs)`);
  const header = [" #", "name".padEnd(22), "rate".padEnd(7), "rating".padEnd(7), "jobs".padEnd(5), "country".padEnd(14), "profile"];
  console.log(`     ${header.join("  ")}`);
  snap.top.forEach((p, i) => {
    const row = [
      String(i + 1).padStart(2),
      cut(p.name, 22).padEnd(22),
      money(p.rate).padEnd(7),
      (p.rating == null ? "—" : p.rating.toFixed(1)).padEnd(7),
      String(p.jobs).padEnd(5),
      cut(p.country ?? "—", 14).padEnd(14),
      p.url.replace(/^https:\/\/www\./, ""),
    ];
    console.log(`     ${row.join("  ")}`);
  });
  if (snap.trends.length) {
    console.log(`     Skills they share:  ${snap.trends.map((t, i) => `${i + 1} ${t.skill} (${t.count})`).join("  ")}`);
  } else {
    console.log("     Skills they share:  none listed.");
  }
}

function fitLine(fit: FitSettings, keptWeights: boolean, keptCutoffs: boolean): string {
  const w = FIT_WEIGHT_KEYS.map((k) => `${k} ${fit.weights[k]}`).join(" · ");
  return `3/4  Fit: ${w}${keptWeights ? " (kept)" : ""} · Strong from ${fit.cutoffs.strong} · Stretch from ${fit.cutoffs.stretch}${keptCutoffs ? " (kept)" : ""}`;
}

/* ---------- prompts ---------- */

/**
 * Readline with a line buffer, so answers piped in all at once (a script, a
 * heredoc) are not lost while an earlier step is still awaiting the network.
 */
class Prompter {
  private queue: string[] = [];
  private waiting: ((line: string | null) => void)[] = [];
  private closed = false;
  private rl = createInterface({ input: stdin, output: stdout, terminal: stdin.isTTY === true });

  constructor() {
    this.rl.on("line", (line) => {
      const next = this.waiting.shift();
      if (next) next(line);
      else this.queue.push(line);
    });
    this.rl.on("close", () => {
      this.closed = true;
      for (const w of this.waiting.splice(0)) w(null);
    });
  }

  async ask(prompt: string): Promise<string> {
    stdout.write(prompt);
    let line: string | null;
    if (this.queue.length) line = this.queue.shift()!;
    else if (this.closed) line = null;
    else line = await new Promise<string | null>((resolve) => this.waiting.push(resolve));
    if (line === null) fail("Input ended before setup finished. Pass the answers as flags (see --help).");
    if (!stdin.isTTY) stdout.write(`${line}\n`);
    return line.trim();
  }

  close(): void {
    this.rl.close();
  }
}

type Interface = Prompter;

async function ask(rl: Interface, prompt: string): Promise<string> {
  return rl.ask(prompt);
}

async function askLane(rl: Interface): Promise<LaneDef> {
  const list = LANES.map((l, i) => `${i + 1} ${l.label}`).join("  ");
  console.log(`1/4  Your lane:  ${list}  ${LANES.length + 1} Other`);
  for (;;) {
    const answer = await ask(rl, "     › ");
    const n = Number(answer);
    if (Number.isInteger(n) && n >= 1 && n <= LANES.length) return LANES[n - 1];
    if (n === LANES.length + 1 || /^other/i.test(answer)) {
      const text = answer.replace(/^other:?\s*/i, "") || (await ask(rl, "     Your lane (e.g. Video Editing) › "));
      if (text) return otherLane(text);
      continue;
    }
    const byId = resolveLane(answer.toLowerCase());
    if (byId) return byId;
    const several = (splitList(answer) ?? []).length > 1;
    console.log(
      several
        ? "     One lane at a time: pick your main one now. Setup asks if you want to add another lane at the end."
        : `     Pick a number 1–${LANES.length + 1}.`,
    );
  }
}

function pickTrends(tokens: string[], snap: MarketSnapshot | undefined): string[] {
  const picked: string[] = [];
  for (const raw of tokens) {
    const n = Number(raw);
    if (snap && Number.isInteger(n) && n >= 1 && n <= snap.trends.length) picked.push(snap.trends[n - 1].skill);
    else if (raw) picked.push(raw);
  }
  const distinct = [...new Map(picked.map((t) => [t.toLowerCase(), t])).values()];
  if (distinct.length !== 3) fail("Pick exactly 3 trends");
  return distinct;
}

async function askTrends(rl: Interface, snap: MarketSnapshot | undefined): Promise<string[]> {
  const prompt = snap
    ? "     Pick 3 (numbers, comma-separated, or type skill names)  › "
    : "     Couldn't reach Freelancer.com. Type your 3 trends (comma-separated)  › ";
  for (;;) {
    try {
      return pickTrends(splitList(await ask(rl, prompt)) ?? [], snap);
    } catch (err) {
      if (err instanceof ExitError) console.log(`     ${err.message}.`);
      else throw err;
    }
  }
}

async function askYesNo(rl: Interface, prompt: string, fallback: boolean): Promise<boolean> {
  const answer = (await ask(rl, prompt)).toLowerCase();
  if (!answer) return fallback;
  return answer.startsWith("y");
}

async function askNumber(rl: Interface, label: string, current: number): Promise<number> {
  for (;;) {
    const answer = await ask(rl, `     ${label} ${current} › `);
    if (!answer) return current;
    const n = Number(answer);
    if (Number.isFinite(n)) return n;
    console.log("     A number, please (Enter keeps the current value).");
  }
}

async function askFit(rl: Interface, current: FitSettings): Promise<FitSettings> {
  console.log("3/4  What counts as a fit for you?  [Enter keeps the value shown]");
  console.log("     What matters most (any whole numbers; they need not add up to 100):");
  const weights = { ...current.weights };
  for (const k of FIT_WEIGHT_KEYS) weights[k] = await askNumber(rl, `${k} (${FIT_WEIGHT_LABELS[k]})`, current.weights[k]);
  console.log("     Cut-offs (score out of 100):");
  const strong = await askNumber(rl, "Strong from", current.cutoffs.strong);
  const stretch = await askNumber(rl, "Stretch from", current.cutoffs.stretch);
  return { weights, cutoffs: { strong, stretch } };
}

async function askRates(rl: Interface, p: ProfileV2): Promise<{ floor: Floors; offLane: string[] }> {
  console.log("4/4  Rates  [Enter keeps the value shown]");
  const hourlyUsd = await askNumber(rl, "hourly floor $", p.budgetFloor.hourlyUsd);
  const fixedUsd = await askNumber(rl, "fixed floor $", p.budgetFloor.fixedUsd);
  const answer = await ask(rl, `     never-want words (comma)  [${p.offLane.join(", ") || "none"}] › `);
  return { floor: { hourlyUsd, fixedUsd }, offLane: answer ? (splitList(answer) ?? []) : p.offLane };
}

/* ---------- database ---------- */

function dbUrl(): string {
  return process.env.TURSO_DATABASE_URL ?? process.env.DATABASE_URL ?? `file:${path.join(process.cwd(), "gigos.db")}`;
}

/** A local file database is migrated before use (idempotent); an empty or missing file becomes a real one. */
async function ensureLocalDb(url: string): Promise<boolean> {
  if (!url.startsWith("file:")) return false;
  const file = url.slice("file:".length);
  const existed = existsSync(file) && statSync(file).size > 0;
  const client = createClient({ url });
  try {
    await migrate(drizzle(client), { migrationsFolder: path.join(process.cwd(), "drizzle") });
  } finally {
    client.close();
  }
  return !existed;
}

async function applyToDb(prev: ProfileV2 | null, next: ProfileV2, full: boolean): Promise<string> {
  const url = dbUrl();
  const created = await ensureLocalDb(url);
  const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN ?? process.env.DATABASE_AUTH_TOKEN });
  try {
    const r = await applyProfileToDb(client, prev, next, { full });
    if (created) return `(created ${url.slice("file:".length)})`;
    const parts = [];
    if (r.rebanded) parts.push(`${r.rebanded} gigs re-banded`);
    if (r.rescored) parts.push(`${r.rescored} open briefs re-scored`);
    return parts.length ? `(${parts.join(", ")})` : "";
  } finally {
    client.close();
  }
}

/** Fetch the profile's first gigs right after a save; creates the database when it does not exist yet. */
async function fetchNow(profile: ProfileV2): Promise<void> {
  const url = dbUrl();
  const authToken = process.env.TURSO_AUTH_TOKEN ?? process.env.DATABASE_AUTH_TOKEN;
  if (await ensureLocalDb(url)) console.log(`     Created ${url.slice("file:".length)}.`);
  const { plan, reason } = await resolvePlan();
  const client = createClient({ url, authToken });
  try {
    const r = await fetchLiveGigs({ client, profile, plan, replaceSeeded: false });
    if (r.skipped) console.log(`     ${r.skipped}`);
    for (const lane of r.lanes) console.log(`     ${lane.label}: ${lane.fetched} fetched, ${lane.kept} kept, ${lane.added} new`);
    if (r.notice) console.log(`     ${r.notice}`);
    if (proLive() && plan.tier === "free") {
      console.log(`     ${GATE_LINE}`);
      console.log(`     ${unlockUrl()}`);
      if (reason && reason !== "no key") console.log(`     Key: ${reason}`);
    }
  } finally {
    client.close();
  }
}

async function keyCommand(key: string): Promise<void> {
  let state;
  try {
    state = await saveKey(key);
  } catch (err) {
    return fail(err instanceof Error ? err.message : String(err));
  }
  if (!key.trim()) return console.log("Key removed.");
  if (!state.live) return console.log(`Key saved. ${PLAN_NAME} is not live yet; it will count once it is.`);
  if (state.tier === "pro") return console.log(`Key saved · ${PLAN_NAME} active${state.renewsAt ? ` until ${state.renewsAt.slice(0, 10)}` : ""}.`);
  if (state.reason === "key not checked yet") return console.log("Key saved · couldn't reach the GigOS service; it will be checked at the next fetch.");
  console.log(`Key saved · not accepted: ${state.reason}.`);
}

/* ---------- commands ---------- */

function laneDefOf(lane: Lane): LaneDef {
  return { id: lane.id, label: lane.label, query: lane.query, secondary: laneDef(lane.id)?.secondary ?? [] };
}

async function marketCommand(laneArg: string): Promise<void> {
  const def = resolveLane(laneArg) ?? fail(`Unknown lane "${laneArg}". Lanes: ${LANES.map((l) => l.id).join(", ")} or other:<your lane>`);
  let snapshot: MarketSnapshot;
  try {
    snapshot = await fetchMarket(def);
  } catch (err) {
    if (err instanceof MarketUnavailableError) fail(`Couldn't reach Freelancer.com: ${err.message}`, 2);
    throw err;
  }
  if (flags.json) {
    console.log(JSON.stringify({ lane: def, snapshot }, null, 2));
    return;
  }
  printMarket(def, snapshot);
}

async function refreshCommand(file: string): Promise<void> {
  const p = readProfile(file);
  if (p.lanes.length === 0) fail("No lanes to refresh yet. Run `npm run setup` first.");
  let next = p;
  for (const lane of p.lanes) {
    if (!lane.query.trim()) {
      console.log(`${lane.label}: no directory query (upgraded v1 lane) — skipped.`);
      continue;
    }
    try {
      const market = await fetchMarket(laneDefOf(lane));
      next = upsertLane(next, { ...lane, market });
      console.log(`${lane.label}: ${market.pool} profiles read, top ${market.top.length}, ${market.trends.length} shared skills.`);
    } catch (err) {
      if (!(err instanceof MarketUnavailableError)) throw err;
      console.log(`${lane.label}: couldn't reach Freelancer.com (${err.message}) — kept the cached market.`);
    }
  }
  writeProfile(next, file);
  console.log(`Saved ${file}.`);
}

async function setupFlow(file: string): Promise<void> {
  const answers = answersFromFlags();
  const yes = flags.yes;
  const rl = yes ? null : new Prompter();
  try {
    const previous = readPreviousProfile(file);
    let prev: ProfileV2 | null = previous.prev;
    let replacing = previous.warning !== null;
    let add = flags.add;
    let firstPass = true;
    console.log("GigOS setup");
    if (previous.warning) console.log(`     ${previous.warning}`);

    for (;;) {
      // 1/4 lane
      let def: LaneDef;
      if (answers.lane) {
        def = resolveLane(answers.lane) ?? fail(`Unknown lane "${answers.lane}". Lanes: ${LANES.map((l) => l.id).join(", ")} or other:<your lane>`);
        console.log(`1/4  Lane: ${def.label}`);
      } else if (rl) {
        def = await askLane(rl);
      } else {
        fail("A lane is required: --lane <id>");
      }

      // A Free machine keeps one lane once the tier is live.
      if (proLive()) {
        const have = prev?.lanes.length ?? 0;
        const grows = add ? (prev?.lanes.some((l) => l.id === def.id) ? have : have + 1) : 1;
        const { plan } = await resolvePlan();
        const limit = laneLimitError(plan, have, grows);
        if (limit) {
          if (!rl) fail(`${limit}\n${unlockUrl()}`);
          console.log(`     ${limit}\n     ${unlockUrl()}`);
          break;
        }
      }

      // 2/4 market + trends
      console.log(`     Fetching the ${def.label} market from Freelancer.com…`);
      let snapshot: MarketSnapshot | undefined;
      try {
        snapshot = await fetchMarket(def);
        printMarket(def, snapshot);
      } catch (err) {
        if (!(err instanceof MarketUnavailableError)) throw err;
        if (yes && !answers.trends) fail("Couldn't reach Freelancer.com; pass --trends a,b,c", 2);
        console.log(`     Couldn't reach Freelancer.com (${err.message}). You can type your 3 trends by hand.`);
      }
      let trends: string[];
      if (answers.trends) trends = pickTrends(answers.trends, snapshot);
      else if (rl) trends = await askTrends(rl, snapshot);
      else fail("Pick exactly 3 trends: --trends a,b,c");
      console.log(`     Trends: ${trends.join(", ")}`);

      const base: ProfileV2 = prev ?? structuredClone(DEFAULT_PROFILE);

      // 3/4 fit (profile-wide: asked once)
      let fit: FitSettings = base.fit;
      if (firstPass) {
        if (yes || answers.weights || answers.cutoffs) {
          const weights = { ...(prev?.fit.weights ?? DEFAULT_FIT.weights), ...(answers.weights ?? {}) };
          const cutoffs = { ...(prev?.fit.cutoffs ?? DEFAULT_FIT.cutoffs), ...(answers.cutoffs ?? {}) };
          fit = validateFit({ weights, cutoffs });
          console.log(fitLine(fit, !answers.weights, !answers.cutoffs));
        } else if (rl) {
          fit = validateFit(await askFit(rl, base.fit));
        }
      }

      // 4/4 rates
      let floor = base.budgetFloor;
      let offLane = base.offLane;
      if (firstPass) {
        if (yes || answers.floor || answers.offLane) {
          floor = answers.floor ?? floor;
          offLane = answers.offLane ?? offLane;
          console.log(`4/4  Rates: hourly floor $${floor.hourlyUsd}${answers.floor ? "" : " (kept)"} · fixed floor $${floor.fixedUsd} · never-want: ${offLane.join(", ") || "none"}${answers.offLane ? "" : " (kept)"}`);
        } else if (rl) {
          ({ floor, offLane } = await askRates(rl, base));
        }
      }

      const lane: Lane = { ...laneFromPick(def, trends), ...(snapshot ? { market: snapshot } : {}) };
      const next = validateProfile({ ...upsertLane(add ? base : { ...base, lanes: [] }, lane), fit, budgetFloor: floor, offLane });
      // Database first: if it fails, the file is untouched and the next run retries it.
      const applied = await applyToDb(prev, next, replacing);
      writeProfile(next, file);
      console.log(`     Saved ${file} · lane "${def.label}" with ${trends.join(", ")}. ${applied}`.trimEnd());

      if (flags.fetch || (rl && firstPass && (await askYesNo(rl, "     Fetch your first 10 gigs now? (Y/n) › ", true)))) {
        await fetchNow(next);
      } else if (proLive()) {
        const { plan, reason } = await resolvePlan();
        if (plan.tier === "free") {
          console.log(`     ${GATE_LINE}\n     ${unlockUrl()}`);
          if (reason && reason !== "no key") console.log(`     Key: ${reason}`);
        }
      }

      if (!rl) break;
      const again = (await ask(rl, "     Add another lane? (y/N) › ")).toLowerCase();
      if (again !== "y" && again !== "yes") break;
      if (proLive()) {
        const { plan } = await resolvePlan();
        const limit = laneLimitError(plan, next.lanes.length, next.lanes.length + 1);
        if (limit) {
          console.log(`     ${limit}\n     ${unlockUrl()}`);
          break;
        }
      }
      prev = next;
      replacing = false;
      add = true;
      firstPass = false;
      delete answers.lane;
      delete answers.trends;
    }
    console.log("     Next: npx tsx scripts/fetch-live-gigs.ts --real  · or open Discover.");
  } finally {
    rl?.close();
  }
}

async function main(): Promise<void> {
  if (flags.help) {
    console.log(HELP);
    return;
  }
  if (flags.profile) process.env.GIGOS_PROFILE = flags.profile;
  const file = profileFile();
  if (flags.key !== undefined) {
    await keyCommand(flags.key);
    if (!flags.lane) return;
  }
  if (flags.market) return marketCommand(flags.market);
  if (flags["refresh-market"]) return refreshCommand(file);
  return setupFlow(file);
}

main().catch((err) => {
  if (err instanceof ExitError) {
    console.error(err.message);
    process.exit(err.code);
  }
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
