// Chips and captain for the coming gameweek: plain, checkable observations
// from FPL's own data (form, season average, fixtures, availability).
// The one estimate is simple and stated on screen: average of form and
// season points per match, adjusted for the fixture and position. Nothing
// here is a recommendation: the screen says so, and every reading lists the
// facts behind it.
import type { PlayerFixture, Row } from "./fpl";

export type ChipKey = "wildcard" | "freehit" | "bboost" | "3xc";
export const CHIP_NAMES: Record<ChipKey, string> = {
  "3xc": "Triple Captain",
  bboost: "Bench Boost",
  freehit: "Free Hit",
  wildcard: "Wildcard",
};
const CHIP_ORDER: ChipKey[] = ["3xc", "bboost", "freehit", "wildcard"];

export type Verdict = "consider" | "save" | "active" | "unavailable";

export type CaptainOption = {
  row: Row;
  expected: number;
  fixtures: PlayerFixture[];
  reasons: string[];
};

// One gameweek's worth for a chip: the value, a short caption for its tile,
// and a plain sentence saying why.
export type ChipWeek = { event: number; value: number; note: string; why: string };

export type ChipReading = {
  key: ChipKey;
  name: string;
  verdict: Verdict;
  headline: string;
  reasons: string[];
  // The best gameweeks for it from now until it expires (best first), with
  // the current squad: shown so the timing behind the advice is visible.
  bestWeeks?: ChipWeek[];
  // The value the weeks are measured in ("pts" or "starters out").
  unit?: string;
};

export type GameweekAdvice = {
  event: number;
  captains: CaptainOption[];
  currentCaptain: CaptainOption | null;
  chips: ChipReading[];
  // True when the season averages were missing (an old saved squad), so the
  // estimates use form alone.
  formOnly: boolean;
};

export type ChipWindow = { name: string; start: number; stop: number };

const UNAVAILABLE = new Set(["i", "s", "u", "n"]);
const one = (value: number) => value.toFixed(1);

export function fixturesIn(row: Row, event: number) {
  return (row.fixtures ?? []).filter((fixture) => fixture.event === event);
}

// Out for the gameweek: injured, suspended or unavailable with no chance given,
// or a 0% chance of playing.
function ruledOut(row: Row) {
  if (row.chance === 0) return true;
  return !!row.status && UNAVAILABLE.has(row.status) && row.chance == null;
}

// FPL's availability news is for the next gameweek only. After it, a
// suspended player is counted back (a ban is usually one match) and an
// injured one at half (return dates are rarely known); a player who has
// left or is otherwise unavailable stays out.
export function availableLater(row: Row): Row {
  if (row.status === "s") return { ...row, status: "a", chance: null };
  if (row.status === "i") return { ...row, status: "d", chance: 50 };
  return row;
}

// ---- The best team for one gameweek (Free Hit) ----
// FPL's squad rules: 2 keepers, 5 defenders, 5 midfielders, 3 forwards; a
// starting XI of 1 keeper, 3-5 defenders, 2-5 midfielders and 1-3 forwards;
// at most 3 players from one club.
const SQUAD_SLOTS: Record<number, number> = { 1: 2, 2: 5, 3: 5, 4: 3 };
const XI_MIN: Record<number, number> = { 1: 1, 2: 3, 3: 2, 4: 1 };
const XI_MAX: Record<number, number> = { 1: 1, 2: 5, 3: 5, 4: 3 };

type Pick = { row: Row; points: number; cost: number };

// The highest-scoring legal XI from these players, by estimate: the best
// keeper and the formation minimums first, then the best of the rest.
// (Club limit and budget are checked by the caller.)
function bestXi(players: Pick[], perClub = Infinity): Pick[] {
  const sorted = [...players].sort((a, b) => b.points - a.points);
  const xi: Pick[] = [];
  const byType: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  const byClub = new Map<number, number>();
  const take = (pick: Pick) => {
    xi.push(pick);
    byType[pick.row.type] += 1;
    byClub.set(pick.row.teamId, (byClub.get(pick.row.teamId) ?? 0) + 1);
  };
  const fits = (pick: Pick, limit: Record<number, number>) =>
    !xi.includes(pick) && byType[pick.row.type] < limit[pick.row.type] && (byClub.get(pick.row.teamId) ?? 0) < perClub;
  for (const type of [1, 2, 3, 4]) {
    for (const pick of sorted) {
      if (byType[type] >= XI_MIN[type]) break;
      if (pick.row.type === type && fits(pick, XI_MIN)) take(pick);
    }
  }
  for (const pick of sorted) {
    if (xi.length >= 11) break;
    if (fits(pick, XI_MAX)) take(pick);
  }
  return xi;
}

// The best Free Hit XI within the budget (the cheapest bench to complete the
// squad is paid for first). Greedy, then the priciest point-per-pound picks
// are swapped for cheaper ones until it fits: close to the best, quickly.
export function bestOneWeekXi(pool: Pick[], budget: number): Pick[] {
  // Only players worth starting are weighed: the best 40 of each position.
  const candidates = [1, 2, 3, 4].flatMap((type) =>
    pool.filter((p) => p.row.type === type && p.points > 0).sort((a, b) => b.points - a.points).slice(0, 40),
  );
  const cheapest = (type: number) =>
    pool.filter((p) => p.row.type === type).map((p) => p.cost).sort((a, b) => a - b);
  const benchCost = (xi: Pick[]) =>
    [1, 2, 3, 4].reduce((sum, type) => {
      const need = SQUAD_SLOTS[type] - xi.filter((p) => p.row.type === type).length;
      return sum + cheapest(type).slice(0, need).reduce((a, b) => a + b, 0);
    }, 0);
  let xi = bestXi(candidates, 3);
  const cost = (team: Pick[]) => team.reduce((sum, p) => sum + p.cost, 0) + benchCost(team);
  for (let guard = 0; guard < 60 && xi.length === 11 && cost(xi) > budget; guard += 1) {
    // The swap losing the fewest points per £ saved.
    let swap: { out: Pick; inn: Pick; rate: number } | null = null;
    const clubs = new Map<number, number>();
    xi.forEach((p) => clubs.set(p.row.teamId, (clubs.get(p.row.teamId) ?? 0) + 1));
    for (const out of xi) {
      for (const inn of candidates) {
        if (inn.row.type !== out.row.type || inn.cost >= out.cost || xi.includes(inn)) continue;
        if (inn.row.teamId !== out.row.teamId && (clubs.get(inn.row.teamId) ?? 0) >= 3) continue;
        const rate = (out.points - inn.points) / (out.cost - inn.cost);
        if (!swap || rate < swap.rate) swap = { out, inn, rate };
      }
    }
    if (!swap) break;
    const { out, inn } = swap;
    xi = xi.map((p) => (p === out ? inn : p));
  }
  return xi;
}

// Points for a clean sheet by position (FPL: keepers and defenders 4,
// midfielders 1, forwards none).
const CLEAN_SHEET_POINTS: Record<number, number> = { 1: 4, 2: 4, 3: 1, 4: 0 };

// Chance of a clean sheet in one match for a club conceding `teamXgc`
// expected goals per 90: goals against follow a Poisson spread, so the
// chance of none is e^-(expected goals against). The opponent's difficulty
// scales it (rating 3 counts as average: 1 is 60%, 5 is 140%).
export function cleanSheetChance(teamXgc: number, fixture: PlayerFixture) {
  return Math.exp(-teamXgc * (0.4 + 0.2 * (fixture.fdr ?? 3)));
}

// Each club's expected goals conceded per 90 minutes, read from its
// most-played keeper (on the pitch for nearly every goal against), from
// FPL's player records. Keepers with under `minMinutes` are passed over.
export function teamXgcFromElements(
  elements: Iterable<{
    element_type: number;
    team: number;
    minutes: number;
    expected_goals_conceded_per_90?: number | string | null;
  }>,
  minMinutes = 270,
) {
  const keepers = new Map<number, { minutes: number; xgc: number }>();
  for (const el of elements) {
    if (el.element_type !== 1 || el.minutes < minMinutes) continue;
    const xgc = Number(el.expected_goals_conceded_per_90);
    if (!Number.isFinite(xgc) || xgc <= 0) continue;
    const current = keepers.get(el.team);
    if (!current || el.minutes > current.minutes) keepers.set(el.team, { minutes: el.minutes, xgc });
  }
  return new Map([...keepers].map(([team, keeper]) => [team, keeper.xgc]));
}

// Points for a goal by position (FPL: keepers and defenders 6, midfielders
// 5, forwards 4); an assist is 3 for everyone.
const GOAL_POINTS: Record<number, number> = { 1: 6, 2: 6, 3: 5, 4: 4 };
// Starts at which this season's numbers count as much as the long-run
// expectation (the price): fewer starts lean on the price.
const SEASON_WEIGHT_AT = 6;

// A player's real level, in points per match. Form (the last 30 days)
// swings with a few matches: a proven player in a dip will score again, and
// a cheap one on a hot run usually cools. So the level rests on firmer
// ground, and form only nudges it:
//   - the season's points per match, steadied by what his chances created
//     (expected goals and assists per 90, for midfielders and forwards with
//     450+ minutes): goals that should have come but haven't still count
//     for something, and lucky ones count for less;
//   - his price, FPL's own long-run rating of him (a £15m forward is
//     expected to score about 7 a match, a £5m one under 3), which carries
//     most of the weight early in the season or for players with few starts.
// Form then moves it by a fifth of the gap.
// Without FPL's player data (price, starts), the plain average of form and
// points per match is used, as before.
export function playerLevel(row: Row) {
  const form = parseFloat(row.form ?? "") || 0;
  const ppg = row.ppg != null && Number.isFinite(row.ppg) ? row.ppg : null;
  const price = (row.price ?? row.buy ?? 0) / 10;
  if (ppg == null) return form;
  if (row.starts == null || price <= 0) return (form + ppg) / 2;

  const priceLevel = 0.5 + 0.45 * price;
  const attacker = row.type === 3 || row.type === 4;
  const underlying =
    attacker && (row.seasonMinutes ?? 0) >= 450 && row.xg90 != null && row.xa90 != null
      ? 2 + row.xg90 * (GOAL_POINTS[row.type] ?? 4) + row.xa90 * 3 + 0.5
      : null;
  const season = underlying != null ? 0.6 * ppg + 0.4 * underlying : ppg;
  const seasonWeight = row.starts / (row.starts + SEASON_WEIGHT_AT);
  const settled = seasonWeight * season + (1 - seasonWeight) * priceLevel;
  return settled + 0.2 * (form - settled);
}

// Estimated points for the gameweek: the player's level (playerLevel), for
// each match (difficulty 1 counts 120%, 5 counts
// 80%; home 105%, away 95%). Doubtful players are scaled by their chance of
// playing; no match or ruled out is 0.
//
// Clean sheets: when the club's expected goals conceded is known (teamXgc),
// the player's past clean sheet points per start are taken out of that
// average and this match's likely clean sheet points (its chance times 4 for
// keepers and defenders, 1 for midfielders) added back, so a good defence
// against a weak attack counts. Without it, keepers and defenders count 85%
// instead: their big scores rest on clean sheets, which repeat less reliably.
function expectedPoints(row: Row, event: number) {
  const fixtures = fixturesIn(row, event);
  if (!fixtures.length || ruledOut(row)) return 0;
  const base = playerLevel(row);
  const fixtureScale = (f: PlayerFixture) => (1.3 - 0.1 * (f.fdr ?? 3)) * (f.venue === "H" ? 1.05 : 0.95);
  const chance = row.status === "d" ? (row.chance ?? 50) / 100 : 1;

  const csPoints = CLEAN_SHEET_POINTS[row.type] ?? 0;
  if (csPoints > 0 && row.teamXgc != null && row.cleanSheets != null && row.starts != null) {
    const pastCleanSheets = row.starts > 0 ? (csPoints * row.cleanSheets) / row.starts : 0;
    const rest = Math.max(0, base - pastCleanSheets);
    const teamXgc = row.teamXgc;
    const total = fixtures.reduce(
      (sum, f) => sum + rest * fixtureScale(f) + csPoints * cleanSheetChance(teamXgc, f),
      0,
    );
    return total * chance;
  }

  const perMatch = fixtures.reduce((sum, f) => sum + fixtureScale(f), 0);
  const position = row.type === 1 || row.type === 2 ? 0.85 : 1;
  return base * perMatch * position * chance;
}

// Adds the clean sheet data the estimate reads (see expectedPoints) to a
// squad row, from FPL's player records and each club's xGC.
export function withCleanSheetData(
  row: Row,
  players: Record<
    number,
    | {
        clean_sheets: number;
        starts: number;
        minutes?: number;
        expected_goals_per_90?: number | string | null;
        expected_assists_per_90?: number | string | null;
      }
    | undefined
  >,
  teamXgc: Map<number, number>,
): Row {
  const player = players[row.id];
  if (!player) return row;
  const per90 = (value: number | string | null | undefined) => {
    const number = Number(value);
    return value != null && value !== "" && Number.isFinite(number) ? number : null;
  };
  return {
    ...row,
    cleanSheets: player.clean_sheets,
    starts: player.starts,
    teamXgc: teamXgc.get(row.teamId) ?? null,
    seasonMinutes: player.minutes,
    xg90: per90(player.expected_goals_per_90),
    xa90: per90(player.expected_assists_per_90),
  };
}

// The same estimate, for the player cards on the home pitch.
export const estimatePoints = expectedPoints;

function describeFixtures(fixtures: PlayerFixture[]) {
  return fixtures.map((f) => `${f.opponent} (${f.venue})`).join(" and ");
}

function captainReasons(row: Row, fixtures: PlayerFixture[]) {
  const reasons: string[] = [];
  if (!fixtures.length) {
    reasons.push("No match this gameweek");
    return reasons;
  }
  if (fixtures.length > 1) reasons.push(`Plays twice: ${describeFixtures(fixtures)}`);
  else {
    const f = fixtures[0];
    reasons.push(
      `${f.venue === "H" ? "Home" : "Away"} vs ${f.opponent}${f.fdr ? `, difficulty ${f.fdr} of 5` : ""}`,
    );
  }
  const form = parseFloat(row.form ?? "");
  if (Number.isFinite(form)) {
    reasons.push(
      row.ppg != null && Number.isFinite(row.ppg)
        ? `Form ${one(form)} in the last 30 days, ${one(row.ppg)} per match this season`
        : `Form ${one(form)} (points per match, last 30 days)`,
    );
  }
  if ((row.type === 3 || row.type === 4) && row.xgi90 != null && row.xgi90 > 0) {
    reasons.push(`${row.xgi90.toFixed(2)} expected goals + assists per 90 minutes`);
  }
  if ((row.type === 1 || row.type === 2) && fixtures.length) {
    const xgc = row.teamXgc;
    reasons.push(
      xgc != null
        ? `Clean sheet chance ${fixtures.map((f) => `${Math.round(cleanSheetChance(xgc, f) * 100)}%`).join(" and ")}`
        : "Defender or keeper: big scores need a clean sheet",
    );
  }
  if (row.status === "d" && row.chance != null) reasons.push(`${row.chance}% chance of playing`);
  if (ruledOut(row)) reasons.push(row.news || "Ruled out");
  const owned = parseFloat(row.ownership ?? "");
  if (Number.isFinite(owned)) {
    if (owned >= 30) reasons.push(`Owned by ${one(owned)}% of managers: many rivals will have him`);
    else if (owned < 10) reasons.push(`Owned by ${one(owned)}%: few rivals have him`);
  }
  return reasons;
}

export function adviseGameweek({
  rows,
  event,
  chipStatuses,
  activeChip,
  chipWindows,
  pool,
  budget,
}: {
  rows: Row[];
  event: number;
  chipStatuses: Record<string, string>;
  activeChip: string | null;
  chipWindows?: ChipWindow[];
  // Every player in the game, priced (`buy`), for the Free Hit team; and
  // what the user could spend on one (bank plus selling prices).
  pool?: Row[];
  budget?: number;
}): GameweekAdvice {
  const formOnly = rows.some((row) => row.ppg == null);
  const option = (row: Row): CaptainOption => {
    const fixtures = fixturesIn(row, event);
    const expected = expectedPoints(row, event);
    return { row, expected, fixtures, reasons: captainReasons(row, fixtures) };
  };

  const starters = rows.filter((row) => row.pos <= 11);
  const ranked = starters.map(option).sort((a, b) => b.expected - a.expected);
  const captains = ranked.slice(0, 3);
  const capRow = starters.find((row) => row.cap);
  const currentCaptain = capRow ? (ranked.find((o) => o.row.id === capRow.id) ?? null) : null;

  // ---- Chip readings ----
  // Each chip is worth more in some gameweeks than others (a double
  // gameweek, a blank, easy fixtures). Its worth is worked out for every
  // gameweek from now until it expires, with the current squad, and this
  // week is compared with the best of the rest: use it now only if no
  // clearly better week is coming. Later weeks count a little less (the
  // squad, form and injuries will have moved on by then).
  const readings: Record<ChipKey, Omit<ChipReading, "key" | "name">> = {} as never;
  const lastEvent = (key: ChipKey) => {
    const window = chipWindows?.find((w) => w.name === key && w.start <= event && event <= w.stop);
    // Without FPL's windows: the season's two halves.
    return window?.stop ?? (event <= 19 ? 19 : 38);
  };
  const weeksFor = (key: ChipKey) => {
    const out: number[] = [];
    for (let e = event; e <= Math.min(38, lastEvent(key)); e += 1) out.push(e);
    return out;
  };
  // The squad as it would stand in a later week (availability news moves on).
  const rowsAt = (e: number) => (e === event ? rows : rows.map(availableLater));
  const discount = (e: number) => Math.pow(0.95, e - event);
  // Plain words for the advice: whole numbers ("about 6 points") and the
  // match said as a person would ("at home to CHE").
  const about = (value: number) => Math.max(0, Math.round(value));
  const matchWords = (row: Row, e: number) => {
    const fixtures = fixturesIn(row, e);
    const one_ = (f: PlayerFixture) => (f.venue === "H" ? `at home to ${f.opponent}` : `away at ${f.opponent}`);
    if (fixtures.length === 0) return "has no game";
    if (fixtures.length > 1) return `plays twice (${fixtures.map(one_).join(", then ")})`;
    return one_(fixtures[0]);
  };
  const matchShort = (row: Row, e: number) => {
    const fixtures = fixturesIn(row, e);
    if (fixtures.length === 0) return "no game";
    return fixtures.map((f) => `${f.opponent} (${f.venue})`).join(" + ");
  };
  const names = (list: string[]) =>
    list.length <= 1 ? list.join("") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;

  // What the chip is worth in gameweek e, and why.
  const worth = (key: ChipKey, e: number): ChipWeek => {
    const squad = rowsAt(e);
    const xi = squad.filter((row) => row.pos <= 11);
    if (key === "3xc") {
      // The best captain in the squad that week: Triple Captain adds his
      // points once more.
      let best: Row | null = null;
      let points = 0;
      squad.forEach((row) => {
        const value = expectedPoints(row, e);
        if (value > points) {
          points = value;
          best = row;
        }
      });
      const pick = best as Row | null;
      if (!pick) return { event: e, value: 0, note: "no one plays", why: "none of your players has a game" };
      return {
        event: e,
        value: points,
        note: `${pick.name}, ${matchShort(pick, e)}`,
        why: `your best captain is ${pick.name} (${matchWords(pick, e)}), worth about ${about(points)} points`,
      };
    }
    if (key === "bboost") {
      const bench = squad.filter((row) => row.pos > 11);
      const total = bench.reduce((sum, row) => sum + expectedPoints(row, e), 0);
      const twice = bench.filter((row) => fixturesIn(row, e).length > 1).length;
      const none = bench.filter((row) => fixturesIn(row, e).length === 0 || ruledOut(row)).length;
      const note = none ? `${none} won't play` : twice ? `${twice} play twice` : "All 4 play";
      const extra = none
        ? `, but ${none} of them won't play`
        : twice
          ? ` (${twice} of them play twice)`
          : "";
      return { event: e, value: total, note, why: `your 4 subs would add about ${about(total)} points${extra}` };
    }
    if (key === "freehit") {
      // Starters with no match (a blank gameweek) or ruled out.
      const missing = xi.filter((row) => fixturesIn(row, e).length === 0 || ruledOut(row));
      if (!pool || pool.length === 0 || budget == null) {
        return {
          event: e,
          value: missing.length,
          note: missing.length ? `${missing.length} of yours out` : "Everyone plays",
          why: missing.length
            ? `${missing.length} of your starters can't play (${names(missing.map((row) => row.name))})`
            : "all your starters have a game",
        };
      }
      // What a one-week team could score over yours: the best XI anyone could
      // pick within your budget that week (fixtures, doubles, blanks, form
      // and injuries all count through the estimate), less your best XI.
      const priced = (row: Row): Pick => ({ row, points: expectedPoints(row, e), cost: row.buy });
      const mine = bestXi(squad.map(priced));
      const minePoints = mine.reduce((sum, p) => sum + p.points, 0);
      const poolAt = e === event ? pool : pool.map(availableLater);
      const best = bestOneWeekXi(poolAt.map(priced), budget);
      const bestPoints = best.reduce((sum, p) => sum + p.points, 0);
      const ids = new Set(squad.map((row) => row.id));
      const newcomers = best
        .filter((p) => !ids.has(p.row.id))
        .sort((a, b) => b.points - a.points)
        .slice(0, 3)
        .map((p) => p.row.name);
      const gain = Math.max(0, bestPoints - minePoints);
      const out = missing.length ? ` ${missing.length} of your starters can't play that week.` : "";
      return {
        event: e,
        value: gain,
        note: missing.length ? `${missing.length} of yours out` : newcomers.slice(0, 2).join(", ") || "Your team",
        why:
          `a one-week team could score about ${about(gain)} more points than yours` +
          (newcomers.length ? `, with ${names(newcomers)}` : "") +
          `.${out}`,
      };
    }
    // Wildcard: players with a problem from that week on (out, poor form,
    // a hard run of fixtures).
    const problems = squad.filter((row) => {
      if (ruledOut(row)) return true;
      if (row.status === "d") return true;
      if (row.pos <= 11 && (parseFloat(row.form ?? "") || 0) < 2) return true;
      const next = (row.fixtures ?? []).filter((f) => f.event >= e && f.event < e + 4 && f.fdr);
      return next.length >= 3 && next.reduce((sum, f) => sum + (f.fdr ?? 3), 0) / next.length >= 3.7;
    });
    return {
      event: e,
      value: problems.length,
      note: `${problems.length} to fix`,
      why:
        problems.length === 0
          ? "none of your players has a problem"
          : `${problems.length} of your players ${problems.length === 1 ? "has" : "have"} a problem`,
    };
  };

  // How much a week must be worth for the chip to be worth playing at all.
  // Free Hit: with the player pool, points gained over your own XI (a
  // one-week team usually beats a settled squad by a little every week, so
  // only a big gain counts); without it, starters missing.
  const fhByPoints = !!pool && pool.length > 0 && budget != null;
  const ENOUGH: Record<ChipKey, number> = { "3xc": 8, bboost: 14, freehit: fhByPoints ? 18 : 4, wildcard: 5 };
  const UNIT: Record<ChipKey, string> = {
    "3xc": "pts",
    bboost: "pts",
    freehit: fhByPoints ? "pts" : "out",
    wildcard: "issues",
  };
  // When it's usually worth playing, in a sentence.
  const TIP: Record<ChipKey, string> = {
    "3xc": "Triple Captain is best kept for a week when your captain plays twice, or has a very easy game.",
    bboost: "Bench Boost is best when all four of your subs play, ideally twice in the same week.",
    freehit: fhByPoints
      ? "Free Hit is best kept for a week when many of your players have no game, or lots of teams play twice."
      : "Free Hit is best kept for a week when 4 or more of your starters can't play.",
    wildcard: "A Wildcard is best when 5 or more players need replacing.",
  };
  const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

  CHIP_ORDER.forEach((key) => {
    const weeks = weeksFor(key).map((e) => worth(key, e));
    const now = weeks[0];
    const later = weeks.slice(1);
    const left = weeks.length; // gameweeks it can still be played in, this one included
    const enough = ENOUGH[key];
    const reasons: string[] = [];
    let verdict: Verdict = "save";
    let headline = "Keep it for now";

    if (key === "wildcard") {
      // A wildcard is about fixing the squad, not one week's score: play it
      // when enough needs changing, or before it expires with work to do.
      reasons.push(`${cap(now.why)} (injured, doubtful, out of form or facing tough games).`);
      if (now.value >= enough) {
        verdict = "consider";
        headline = "Worth using now";
      } else if (left <= 3 && now.value >= 2) {
        verdict = "consider";
        headline = "Use it before it runs out";
        reasons.push(`It runs out after GW ${lastEvent(key)}, so use it to fix these players rather than lose it.`);
      } else {
        reasons.push(TIP.wildcard);
      }
    } else {
      const bestLater = later.reduce<ChipWeek | null>(
        (top, week) => (!top || week.value * discount(week.event) > top.value * discount(top.event) ? week : top),
        null,
      );
      const laterWorth = bestLater ? bestLater.value * discount(bestLater.event) : 0;
      reasons.push(`This week: ${now.why}${now.why.endsWith(".") ? "" : "."}`);
      const laterLine = (week: ChipWeek) => `GW ${week.event} looks better: ${week.why}${week.why.endsWith(".") ? "" : "."}`;
      // Wait only for a week that is itself worth playing it in: one clearly
      // better, or this week isn't good enough and that one is.
      if (
        bestLater &&
        bestLater.value >= enough &&
        (laterWorth > now.value * 1.15 || (now.value < enough && bestLater.value > now.value))
      ) {
        headline = `Wait for GW ${bestLater.event}`;
        reasons.push(laterLine(bestLater));
      } else if (now.value >= enough) {
        verdict = "consider";
        headline = "Use it now";
        if (bestLater) reasons.push(`No better week is coming before it runs out (GW ${lastEvent(key)}).`);
      } else if (left <= 2 && bestLater && bestLater.value > now.value) {
        // The last chance is next week, and it is the better one.
        headline = `Wait for GW ${bestLater.event}`;
        reasons.push(laterLine(bestLater));
      } else if (left <= 2 && now.value > 0) {
        verdict = "consider";
        headline = "Use it before it runs out";
        reasons.push("No better week is left, so it's better to use it than lose it.");
      } else {
        reasons.push(TIP[key]);
      }
    }

    // (Not for the Wildcard: its "worth" counts problems, so its top weeks
    // would be the worst ones.)
    const bestWeeks = key === "wildcard" ? [] : [...weeks]
      .filter((week) => week.value > 0)
      .sort((a, b) => b.value * discount(b.event) - a.value * discount(a.event))
      .slice(0, 3)
      .sort((a, b) => a.event - b.event);
    readings[key] = { verdict, headline, reasons, bestWeeks, unit: UNIT[key] };
  });

  const chips: ChipReading[] = CHIP_ORDER.map((key) => {
    const name = CHIP_NAMES[key];
    if (activeChip === key) {
      return { key, name, verdict: "active", headline: "Active this gameweek", reasons: [] };
    }
    if (chipStatuses[key] !== "available") {
      return {
        key,
        name,
        verdict: "unavailable",
        headline: chipStatuses[key] === "played" ? "Already used" : "Not available",
        reasons: [],
      };
    }
    if (activeChip) {
      return { key, name, verdict: "unavailable", headline: "One chip per week", reasons: [`You're already playing ${CHIP_NAMES[activeChip as ChipKey] ?? "another chip"} this week.`] };
    }
    const reading = readings[key];
    // Use it or lose it: the chip's window closes soon.
    const window = chipWindows?.find((w) => w.name === key && w.start <= event && event <= w.stop);
    const reasons = [...reading.reasons];
    if (window && window.stop - event <= 3 && !reading.headline.includes("runs out")) {
      reasons.unshift(
        window.stop === event
          ? "Last chance: it runs out after this week."
          : `It runs out after GW ${window.stop}, so you have ${window.stop - event + 1} weeks left to use it.`,
      );
    }
    return { key, name, ...reading, reasons };
  });

  return { event, captains, currentCaptain, chips, formOnly };
}
