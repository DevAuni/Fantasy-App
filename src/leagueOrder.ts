// The order the user has put their leagues in, kept on the device.
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { FplLeague } from "./fpl";

const STORAGE_LEAGUE_ORDER = "profpl_league_order";

export const leagueKey = (league: FplLeague) => `${league.kind}-${league.id}`;

export async function loadLeagueOrder(): Promise<string[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_LEAGUE_ORDER);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

export function saveLeagueOrder(order: string[]) {
  AsyncStorage.setItem(STORAGE_LEAGUE_ORDER, JSON.stringify(order)).catch(() => {});
}

// Leagues in the saved order. Leagues the order doesn't know yet (just
// joined or created) go first, in FPL's order, so they're easy to find.
export function applyLeagueOrder(leagues: FplLeague[], order: string[]): FplLeague[] {
  const position = new Map(order.map((key, index) => [key, index]));
  const fresh = leagues.filter((league) => !position.has(leagueKey(league)));
  const known = leagues
    .filter((league) => position.has(leagueKey(league)))
    .sort((a, b) => position.get(leagueKey(a))! - position.get(leagueKey(b))!);
  return [...fresh, ...known];
}

// Move one of the leagues shown from one place to another, and return the
// new order for all of them (other types of league keep their places).
export function moveLeague(
  leagues: FplLeague[],
  order: string[],
  shown: FplLeague[],
  from: number,
  to: number,
): string[] {
  if (from === to || from < 0 || to < 0 || from >= shown.length || to >= shown.length) return order;
  const keys = applyLeagueOrder(leagues, order).map(leagueKey);
  const shownKeys = shown.map(leagueKey);
  const slots = new Set(shownKeys);
  const [moved] = shownKeys.splice(from, 1);
  shownKeys.splice(to, 0, moved);
  // Refill the shown leagues' slots in their new order.
  let next = 0;
  return keys.map((key) => (slots.has(key) ? shownKeys[next++] : key));
}
