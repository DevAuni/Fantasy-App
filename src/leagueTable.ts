// The Premier League table, worked out from FPL's fixture list (FPL gives
// every match's score but no table). Matches in play count with their
// current score, so during a gameweek the table moves live; such a table is
// marked provisional.
import { FRESH, fplJson } from "./fplCache";
import { loadFplBasics } from "./fplPublic";
import type { Fixture } from "./MatchCentre";

export const ALL_FIXTURES = "fixtures/";
export const eventFixturesPath = (event: number) => `fixtures/?event=${event}`;

export type FormResult = "W" | "D" | "L";

export type TableRow = {
  teamId: number;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  // The last five results, oldest first.
  form: FormResult[];
  // A match of theirs is being played now (counted at its current score).
  playingNow: boolean;
};

export type LeagueTable = { rows: TableRow[]; live: boolean };

const inPlay = (f: Fixture) => f.started && !f.finished_provisional;

// `all`: every fixture of the season. `current`: the gameweek in play, read
// more often, so its scores are the freshest; it replaces those matches.
export function buildTable(all: Fixture[], current: Fixture[], teamIds: number[]): LeagueTable {
  const fresh = new Map(current.map((f) => [f.id, f]));
  const fixtures = all.map((f) => fresh.get(f.id) ?? f);
  const rows = new Map<number, TableRow & { results: { at: string; result: FormResult }[] }>();
  const row = (teamId: number) => {
    let found = rows.get(teamId);
    if (!found) {
      found = {
        teamId,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: 0,
        goalsAgainst: 0,
        goalDifference: 0,
        points: 0,
        form: [],
        playingNow: false,
        results: [],
      };
      rows.set(teamId, found);
    }
    return found;
  };
  teamIds.forEach(row);

  let live = false;
  fixtures.forEach((f) => {
    if (!f.started || f.team_h_score == null || f.team_a_score == null) return;
    const playing = inPlay(f);
    if (playing) live = true;
    const sides: [number, number, number][] = [
      [f.team_h, f.team_h_score, f.team_a_score],
      [f.team_a, f.team_a_score, f.team_h_score],
    ];
    sides.forEach(([teamId, scored, conceded]) => {
      const r = row(teamId);
      const result: FormResult = scored > conceded ? "W" : scored < conceded ? "L" : "D";
      r.played += 1;
      r.goalsFor += scored;
      r.goalsAgainst += conceded;
      if (result === "W") {
        r.won += 1;
        r.points += 3;
      } else if (result === "D") {
        r.drawn += 1;
        r.points += 1;
      } else {
        r.lost += 1;
      }
      if (playing) r.playingNow = true;
      // Form counts finished matches only.
      else r.results.push({ at: f.kickoff_time ?? "", result });
    });
  });

  const list = [...rows.values()].map(({ results, ...r }) => ({
    ...r,
    goalDifference: r.goalsFor - r.goalsAgainst,
    form: results
      .sort((a, b) => a.at.localeCompare(b.at))
      .slice(-5)
      .map((entry) => entry.result),
  }));
  // Points, then goal difference, then goals scored (the league's order).
  list.sort(
    (a, b) =>
      b.points - a.points || b.goalDifference - a.goalDifference || b.goalsFor - a.goalsFor || a.teamId - b.teamId,
  );
  return { rows: list, live };
}

// Everything the Matches tab needs before it shows: names, the season's
// fixtures (for the table) and the gameweek's (for the scores).
export function loadMatchesTab(event: number) {
  return Promise.all([
    loadFplBasics(),
    fplJson<Fixture[]>(ALL_FIXTURES, FRESH.bootstrap),
    fplJson<Fixture[]>(eventFixturesPath(event), FRESH.live),
  ]);
}

