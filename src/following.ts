// Managers the user follows: other FPL teams, followed from their team page
// or found by team ID, listed on the Following page. Kept on the phone (FPL
// has no following of its own), so the list stays between visits.
import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { FRESH, fplJson } from "./fplCache";

const KEY = "profpl_following";

export type Followed = { entry: number; teamName: string; managerName: string };

type Change = (current: Followed[]) => Followed[];

let list: Followed[] = [];
// True once the saved list has been read. Until then nothing is written, so
// a slow or failed read can never replace the saved list with a shorter one.
let loaded = false;
let loading: Promise<Followed[]> | null = null;
// Follows and unfollows made before the saved list was read; applied on top
// of it once it is.
let pending: Change[] = [];
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// The saved list, or null if storage could not be read (tried a few times).
async function readSaved(): Promise<Followed[] | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    let raw: string | null;
    try {
      raw = await AsyncStorage.getItem(KEY);
    } catch {
      await wait(300 * (attempt + 1));
      continue;
    }
    try {
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed)
        ? parsed.filter((item): item is Followed => typeof item?.entry === "number")
        : [];
    } catch {
      return []; // unreadable data: nothing to keep
    }
  }
  return null;
}

function write() {
  AsyncStorage.setItem(KEY, JSON.stringify(list)).catch(() => {});
}

// Read at launch; the page and the follow buttons draw from memory. If the
// read fails, the next call tries again.
export function loadFollowing(): Promise<Followed[]> {
  if (loaded) return Promise.resolve(list);
  if (!loading) {
    loading = (async () => {
      const saved = await readSaved();
      loading = null;
      if (saved === null) return list;
      list = pending.reduce((current, change) => change(current), saved);
      loaded = true;
      if (pending.length) {
        pending = [];
        write();
      }
      notify();
      return list;
    })();
  }
  return loading;
}

function apply(change: Change) {
  list = change(list);
  notify();
  if (loaded) write();
  else {
    pending.push(change);
    loadFollowing();
  }
}

export function follow(team: Followed) {
  apply((current) => (current.some((item) => item.entry === team.entry) ? current : [team, ...current]));
}

export function unfollow(entry: number) {
  apply((current) => current.filter((item) => item.entry !== entry));
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const snapshot = () => list;

// The followed managers, kept current on every screen that shows them.
export function useFollowing() {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

// A team's public summary: names, this gameweek's points, season total and
// overall rank. null if FPL has no team with that ID; a failed read throws.
export type TeamSummary = {
  entry: number;
  teamName: string;
  managerName: string;
  eventPoints: number | null;
  totalPoints: number | null;
  overallRank: number | null;
};

export async function loadTeamSummary(entry: number): Promise<TeamSummary | null> {
  try {
    const data = await fplJson(`entry/${entry}/`, FRESH.bootstrap);
    if (!data || typeof data.name !== "string") return null;
    return {
      entry,
      teamName: data.name,
      managerName: [data.player_first_name, data.player_last_name].filter(Boolean).join(" "),
      eventPoints: typeof data.summary_event_points === "number" ? data.summary_event_points : null,
      totalPoints: typeof data.summary_overall_points === "number" ? data.summary_overall_points : null,
      overallRank: typeof data.summary_overall_rank === "number" ? data.summary_overall_rank : null,
    };
  } catch (error) {
    // FPL answers 404 for an ID with no team; anything else is a failed read.
    if (error instanceof Error && error.message.includes("404")) return null;
    throw error;
  }
}

// Summaries of every followed team, read before the page opens (and kept,
// so it opens complete). A few at a time, so a long list doesn't flood FPL.
const summaries = new Map<number, TeamSummary>();

export async function loadFollowingSummaries(): Promise<void> {
  const teams = await loadFollowing();
  for (let i = 0; i < teams.length; i += 6) {
    const batch = await Promise.all(teams.slice(i, i + 6).map((team) => loadTeamSummary(team.entry).catch(() => null)));
    batch.forEach((summary) => {
      if (summary) summaries.set(summary.entry, summary);
    });
  }
}

export function peekSummary(entry: number): TeamSummary | null {
  return summaries.get(entry) ?? null;
}

export function rememberSummary(summary: TeamSummary) {
  summaries.set(summary.entry, summary);
}
