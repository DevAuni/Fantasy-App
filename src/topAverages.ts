// Estimated average gameweek score of the top 5%, 10% and 20% of all FPL
// managers by overall rank. FPL publishes no such figure, so it is estimated
// from a sample of its overall league table (league 314): a few pages of 50
// managers spread evenly through each band (0-5%, 5-10%, 10-20%), 12 pages
// in all. FPL's table only holds the latest gameweek's scores, so this is
// only for that gameweek.
import { FRESH, fplJson } from "./fplCache";

export type TopAverages = { top5: number; top10: number; top20: number };

const OVERALL_LEAGUE = 314;
const PER_PAGE = 50;
// Pages read in each band.
const PAGES_PER_BAND = 4;

type StandingsPage = { standings?: { results?: { event_total?: number }[] } };

// Kept for FRESH.settled: the latest gameweek's scores keep moving while it
// is in play, so an answer kept for the whole session would go stale.
const cache = new Map<number, { at: number; promise: Promise<TopAverages | null> }>();

// The average of one band of ranks [from, to) as shares of all players.
async function bandAverage(totalPlayers: number, from: number, to: number) {
  const firstPage = Math.floor((totalPlayers * from) / PER_PAGE) + 1;
  const lastPage = Math.max(firstPage, Math.floor((totalPlayers * to) / PER_PAGE));
  const span = lastPage - firstPage + 1;
  const pages = Array.from({ length: PAGES_PER_BAND }, (_, i) =>
    firstPage + Math.min(span - 1, Math.floor(((i + 0.5) / PAGES_PER_BAND) * span)),
  );
  const results = await Promise.all(
    pages.map((page) =>
      fplJson<StandingsPage>(`leagues-classic/${OVERALL_LEAGUE}/standings/?page_standings=${page}`, FRESH.settled)
        .then((data) => data?.standings?.results ?? [])
        .catch(() => []),
    ),
  );
  const scores = results.flat().map((row) => row.event_total).filter((v): v is number => typeof v === "number");
  if (scores.length < PER_PAGE) return null;
  return scores.reduce((sum, v) => sum + v, 0) / scores.length;
}

// For the latest gameweek only (`event`, used to keep one answer per
// gameweek for a few minutes). Null if FPL couldn't be read.
export function loadTopAverages(event: number): Promise<TopAverages | null> {
  const hit = cache.get(event);
  let pending = hit && Date.now() - hit.at < FRESH.settled ? hit.promise : undefined;
  if (!pending) {
    pending = fplJson<{ total_players?: number }>("bootstrap-static/", FRESH.bootstrap)
      .then(async (basics) => {
        const total = basics?.total_players ?? 0;
        if (total < 1000) return null;
        const [a, b, c] = await Promise.all([
          bandAverage(total, 0, 0.05),
          bandAverage(total, 0.05, 0.1),
          bandAverage(total, 0.1, 0.2),
        ]);
        if (a == null || b == null || c == null) return null;
        return {
          top5: Math.round(a),
          // Each band weighted by its share of the players.
          top10: Math.round((a + b) / 2),
          top20: Math.round((a + b + 2 * c) / 4),
        };
      })
      .catch(() => null);
    // Only good answers are kept; a failure is tried again next time.
    const entry = { at: Date.now(), promise: pending };
    pending.then((value) => {
      if (!value && cache.get(event) === entry) cache.delete(event);
    });
    cache.set(event, entry);
  }
  return pending;
}
