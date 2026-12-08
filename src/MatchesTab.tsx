// The Matches tab: the gameweek's scores (live, results and kick-offs) and
// the Premier League table, side by side behind two tabs. The table is
// worked out from FPL's fixtures (see leagueTable.ts) and, while matches are
// being played, counts them at their current score.
import { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Pressable, ScrollView, Text, View } from "react-native";
import { MatchCentre } from "./MatchCentre";
import type { Fixture } from "./MatchCentre";
import { loadFplBasics, peekFplBasics } from "./fplPublic";
import type { FplBasics } from "./fplPublic";
import { FRESH, fplJson, peekFpl } from "./fplCache";
import { ALL_FIXTURES, buildTable, eventFixturesPath } from "./leagueTable";
import type { FormResult } from "./leagueTable";
import { THEME } from "./theme";

const INK = THEME.ink;
const SOFT = THEME.soft;
const MUTED = THEME.muted;
const LINE = THEME.line;
const LIVE_REFRESH_MS = 30_000;
// Places that go to the Champions League, and the three that go down.
const TOP_PLACES = 4;
const DROP_PLACES = 3;
const EUROPE = "#3d8bfd";

type View_ = "scores" | "table";

function Segmented({ value, onChange }: { value: View_; onChange: (v: View_) => void }) {
  const options: { id: View_; label: string }[] = [
    { id: "scores", label: "Scores" },
    { id: "table", label: "Point Table" },
  ];
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        marginHorizontal: 16,
        marginTop: 10,
        marginBottom: 8,
        padding: 3,
        borderRadius: 12,
        backgroundColor: THEME.surface,
        borderWidth: 1,
        borderColor: "rgba(255, 255, 255, 0.1)",
      }}
    >
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable
            key={option.id}
            onPress={() => onChange(option.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={({ pressed }) => ({
              flex: 1,
              height: 36,
              borderRadius: 9,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: active ? THEME.accent : pressed ? "rgba(255, 255, 255, 0.06)" : "transparent",
            })}
          >
            <Text style={{ color: active ? THEME.onAccent : SOFT, fontSize: 13.5, fontWeight: active ? "800" : "600" }}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const FORM_COLOUR: Record<FormResult, string> = { W: "#1aa65a", D: "#c9cdd6", L: "#d9344f" };

// The last five results as small lettered tags (W, D, L), oldest first:
// coloured like a result, and with the letter, so they read without a key.
function FormTags({ form }: { form: FormResult[] }) {
  if (form.length === 0) return null;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 2, marginTop: 3 }}>
      {form.map((result, index) => (
        <View
          key={index}
          style={{
            width: 14,
            height: 14,
            borderRadius: 3,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: FORM_COLOUR[result],
          }}
        >
          <Text style={{ color: result === "D" ? "#1b1f1d" : "#ffffff", fontSize: 8.5, fontWeight: "800" }}>{result}</Text>
        </View>
      ))}
    </View>
  );
}

// Column widths of the table.
const COL = { pos: 22, num: 24, gd: 32, pts: 32 } as const;

function Head({ label, width }: { label: string; width: number }) {
  return (
    <Text style={{ width, textAlign: "center", color: MUTED, fontSize: 10, fontWeight: "700", letterSpacing: 0.6 }}>
      {label}
    </Text>
  );
}

function TableView({
  event,
  myClubs,
}: {
  // The gameweek in play (or next), whose scores are read often.
  event: number;
  // Clubs your players are at, by id.
  myClubs: Set<number>;
}) {
  // Read before the tab opened (see loadMatchesTab), so it starts complete.
  const [basics, setBasics] = useState<FplBasics | null>(peekFplBasics);
  const [all, setAll] = useState<Fixture[] | null>(() => {
    const ready = peekFpl(ALL_FIXTURES);
    return Array.isArray(ready) ? ready : null;
  });
  const [current, setCurrent] = useState<Fixture[]>(() => {
    const ready = peekFpl(eventFixturesPath(event));
    return Array.isArray(ready) ? ready : [];
  });
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval> | null = null;
    const load = () => {
      if (inFlight.current || AppState.currentState !== "active") return;
      inFlight.current = true;
      Promise.all([
        loadFplBasics(),
        fplJson<Fixture[]>(ALL_FIXTURES, FRESH.bootstrap),
        fplJson<Fixture[]>(eventFixturesPath(event), FRESH.live),
      ])
        .then(([nextBasics, nextAll, nextCurrent]) => {
          if (!active) return;
          setBasics(nextBasics);
          setAll(Array.isArray(nextAll) ? nextAll : []);
          const list = Array.isArray(nextCurrent) ? nextCurrent : [];
          setCurrent(list);
          setFailed(false);
          // While a match is on, the table follows it.
          const anyLive = list.some((f) => f.started && !f.finished);
          if (anyLive && !timer) timer = setInterval(load, LIVE_REFRESH_MS);
          if (!anyLive && timer) {
            clearInterval(timer);
            timer = null;
          }
        })
        .catch(() => active && setFailed(true))
        .finally(() => {
          inFlight.current = false;
        });
    };
    load();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") load();
    });
    return () => {
      active = false;
      if (timer) clearInterval(timer);
      subscription.remove();
    };
  }, [event]);

  const table = useMemo(
    () => (all && basics ? buildTable(all, current, [...basics.teams.keys()]) : null),
    [all, current, basics],
  );

  if (!table || !basics) {
    return (
      <Text style={{ color: MUTED, fontSize: 13, textAlign: "center", marginTop: 40 }}>
        {failed ? "Couldn't load the table from FPL. Check your connection." : "Loading the table…"}
      </Text>
    );
  }

  const count = table.rows.length;
  return (
    <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 28 }}>
      {table.live && (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 8, marginLeft: 2 }}>
          <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: THEME.good }} />
          <Text style={{ color: THEME.good, fontSize: 12, fontWeight: "700" }}>
            Live table: matches in play count at their current score
          </Text>
        </View>
      )}
      <View style={{ borderRadius: 12, overflow: "hidden", backgroundColor: THEME.surface }}>
        <View style={{ flexDirection: "row", alignItems: "center", paddingVertical: 8, paddingRight: 8, borderBottomWidth: 1, borderBottomColor: LINE }}>
          <Head label="#" width={COL.pos + 6} />
          <Text style={{ flex: 1, color: MUTED, fontSize: 10, fontWeight: "700", letterSpacing: 0.6, paddingLeft: 4 }}>CLUB</Text>
          <Head label="P" width={COL.num} />
          <Head label="W" width={COL.num} />
          <Head label="D" width={COL.num} />
          <Head label="L" width={COL.num} />
          <Head label="GD" width={COL.gd} />
          <Head label="PTS" width={COL.pts} />
        </View>
        {table.rows.map((row, index) => {
          const position = index + 1;
          const team = basics.teams.get(row.teamId);
          const zone =
            position <= TOP_PLACES ? EUROPE : position > count - DROP_PLACES ? THEME.bad : "transparent";
          const mine = myClubs.has(row.teamId);
          return (
            <View
              key={row.teamId}
              accessible
              accessibilityLabel={`${position}. ${team?.name ?? "?"}, ${row.points} points, played ${row.played}, goal difference ${row.goalDifference}${
                row.playingNow ? ", playing now" : ""
              }`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 8,
                paddingRight: 8,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: LINE,
                backgroundColor: mine ? "rgba(0, 217, 130, 0.06)" : "transparent",
              }}
            >
              {/* Champions League places in blue, the drop zone in red. */}
              <View style={{ width: 3, alignSelf: "stretch", backgroundColor: zone, marginRight: 3 }} />
              <Text style={{ width: COL.pos, textAlign: "center", color: SOFT, fontSize: 12, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                {position}
              </Text>
              <View style={{ flex: 1, paddingLeft: 4 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Text numberOfLines={1} style={{ flexShrink: 1, color: INK, fontSize: 13, fontWeight: "700" }}>
                    {team?.name ?? "?"}
                  </Text>
                  {row.playingNow && <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: THEME.good }} />}
                </View>
                <FormTags form={row.form} />
              </View>
              {[row.played, row.won, row.drawn, row.lost].map((value, i) => (
                <Text key={i} style={{ width: COL.num, textAlign: "center", color: SOFT, fontSize: 12, fontVariant: ["tabular-nums"] }}>
                  {value}
                </Text>
              ))}
              <Text style={{ width: COL.gd, textAlign: "center", color: SOFT, fontSize: 12, fontVariant: ["tabular-nums"] }}>
                {row.goalDifference > 0 ? `+${row.goalDifference}` : row.goalDifference}
              </Text>
              <Text style={{ width: COL.pts, textAlign: "center", color: INK, fontSize: 13, fontWeight: "800", fontVariant: ["tabular-nums"] }}>
                {row.points}
              </Text>
            </View>
          );
        })}
      </View>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 12, marginTop: 10, marginLeft: 2 }}>
        {[
          { color: EUROPE, label: "Champions League" },
          { color: THEME.bad, label: "Relegation" },
          { color: "rgba(0, 217, 130, 0.5)", label: "Your players' clubs" },
        ].map((item) => (
          <View key={item.label} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: item.color }} />
            <Text style={{ color: MUTED, fontSize: 10.5 }}>{item.label}</Text>
          </View>
        ))}
      </View>
      <Text style={{ color: MUTED, fontSize: 10.5, lineHeight: 15, marginTop: 8, marginLeft: 2 }}>
        {"Under each club: its last five results (W win, D draw, L loss), oldest first."}
      </Text>
    </ScrollView>
  );
}

export function MatchesTab({
  event,
  myPlayerIds,
  myClubs,
}: {
  // The gameweek in play (or the next one): shown first in Scores.
  event: number;
  myPlayerIds: number[];
  myClubs: Set<number>;
}) {
  const [view, setView] = useState<View_>("scores");
  return (
    <View style={{ flex: 1 }}>
      <Segmented value={view} onChange={setView} />
      {view === "scores" ? (
        <MatchCentre embedded startEvent={event} myPlayerIds={myPlayerIds} />
      ) : (
        <TableView event={event} myClubs={myClubs} />
      )}
    </View>
  );
}
