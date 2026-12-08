// "Chips & captain": for the coming gameweek, the strongest captain options
// in the user's lineup and a reading on each chip, with the facts behind them.
// Observations from FPL data only; the decision stays with the user.
import { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Row } from "./fpl";
import { AppSymbol } from "./AppSymbol";
import { PlayerArt } from "./Pitch";
import { FOOTER_HEIGHT, ScreenBackground, THEME } from "./theme";
import { Divider, Group, Heading } from "./leagueUi";
import { adviseGameweek } from "./gameweekAdvice";
import type { ChipReading, ChipWindow, Verdict } from "./gameweekAdvice";
import { loadFplBasics, peekFplBasics } from "./fplPublic";

const INK = THEME.ink;
const SOFT = THEME.soft;
const MUTED = THEME.muted;
const DISCLAIMER =
  "These are observations from FPL data, not recommendations. Every decision about your team is yours.";

const VERDICT_STYLE: Record<Verdict, { color: string; background: string }> = {
  consider: { color: THEME.accent, background: THEME.accentSoft },
  save: { color: SOFT, background: "rgba(255, 255, 255, 0.07)" },
  active: { color: "#f2c14e", background: "rgba(242, 193, 78, 0.14)" },
  unavailable: { color: MUTED, background: "transparent" },
};

function Reasons({ items }: { items: string[] }) {
  return (
    <View style={{ marginTop: 6, gap: 3 }}>
      {items.map((text) => (
        <View key={text} style={{ flexDirection: "row", gap: 7 }}>
          <Text style={{ color: MUTED, fontSize: 12.5, lineHeight: 18 }}>•</Text>
          <Text style={{ flex: 1, color: SOFT, fontSize: 12.5, lineHeight: 18 }}>{text}</Text>
        </View>
      ))}
    </View>
  );
}

// The chip's best gameweeks from now until it expires: a row of small
// tiles, this gameweek's outlined, so the timing behind the advice shows.
function BestWeeks({ chip, event }: { chip: ChipReading; event: number }) {
  const weeks = chip.bestWeeks ?? [];
  if (weeks.length === 0) return null;
  const top = Math.max(...weeks.map((week) => week.value));
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={{ color: MUTED, fontSize: 10.5, fontWeight: "700", letterSpacing: 0.8, marginBottom: 6 }}>
        BEST WEEKS TO USE IT
      </Text>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {weeks.map((week) => {
          const now = week.event === event;
          const best = week.value === top;
          return (
            <View
              key={week.event}
              accessible
              accessibilityLabel={`Gameweek ${week.event}${now ? ", this week" : ""}: ${
                chip.unit === "pts" ? `about ${Math.round(week.value)} points` : `${week.value} ${chip.unit}`
              }, ${week.note}`}
              style={{
                flex: 1,
                paddingVertical: 7,
                paddingHorizontal: 8,
                borderRadius: 10,
                backgroundColor: best ? THEME.accentSoft : "rgba(255, 255, 255, 0.05)",
                borderWidth: 1,
                borderColor: now ? THEME.accent : best ? THEME.accentLine : "rgba(255, 255, 255, 0.06)",
              }}
            >
              <Text style={{ color: now ? THEME.accent : SOFT, fontSize: 10.5, fontWeight: "700" }}>
                {now ? `GW ${week.event} · now` : `GW ${week.event}`}
              </Text>
              <Text style={{ color: INK, fontSize: 15, fontWeight: "800", marginTop: 1, fontVariant: ["tabular-nums"] }}>
                {chip.key === "freehit" && chip.unit === "pts" ? "+" : "~"}
                {Math.round(week.value)}
                <Text style={{ color: MUTED, fontSize: 10, fontWeight: "600" }}>{` ${chip.unit}`}</Text>
              </Text>
              <Text numberOfLines={2} style={{ color: MUTED, fontSize: 10, lineHeight: 13, marginTop: 2 }}>
                {week.note}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function ChipRow({ chip, event }: { chip: ChipReading; event: number }) {
  const style = VERDICT_STYLE[chip.verdict];
  const dim = chip.verdict === "unavailable";
  return (
    <View
      accessible
      accessibilityLabel={`${chip.name}: ${chip.headline}. ${chip.reasons.join(". ")}`}
      style={{ paddingHorizontal: 14, paddingVertical: 13, opacity: dim ? 0.6 : 1 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <Text style={{ color: INK, fontSize: 15, fontWeight: "600" }}>{chip.name}</Text>
        <View
          style={{
            paddingHorizontal: 9,
            paddingVertical: 3,
            borderRadius: 10,
            backgroundColor: style.background,
            borderWidth: chip.verdict === "unavailable" ? 1 : 0,
            borderColor: "rgba(255, 255, 255, 0.12)",
          }}
        >
          <Text style={{ color: style.color, fontSize: 11.5, fontWeight: "600" }}>{chip.headline}</Text>
        </View>
      </View>
      {chip.reasons.length > 0 && <Reasons items={chip.reasons} />}
      {!dim && chip.verdict !== "active" && <BestWeeks chip={chip} event={event} />}
    </View>
  );
}

export function GameweekHelper({
  rows,
  pool,
  budget,
  event,
  eventName,
  chipStatuses,
  activeChip,
  onBack,
}: {
  // The lineup as it stands in the app, unsaved changes included.
  rows: Row[];
  // Every player in the game and the money for a Free Hit team.
  pool?: Row[];
  budget?: number;
  event: number;
  eventName: string;
  chipStatuses: Record<string, string>;
  activeChip: string | null;
  onBack: () => void;
}) {
  const insets = useSafeAreaInsets();
  // Read before the page opens (see openWhenReady), so it starts complete.
  const [chipWindows, setChipWindows] = useState<ChipWindow[] | undefined>(() => peekFplBasics()?.chipWindows);

  useEffect(() => {
    let active = true;
    loadFplBasics()
      .then((basics) => {
        if (active) setChipWindows(basics.chipWindows);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const advice = useMemo(
    () => adviseGameweek({ rows, event, chipStatuses, activeChip, chipWindows, pool, budget }),
    [rows, event, chipStatuses, activeChip, chipWindows, pool, budget],
  );
  const top = advice.captains[0];
  const current = advice.currentCaptain;
  const captainIsTop = !!top && !!current && top.row.id === current.row.id;

  return (
    <View style={{ flex: 1, backgroundColor: THEME.bg }}>
      <ScreenBackground />
      <View style={{ paddingTop: insets.top + 6, paddingHorizontal: 16 }}>
        <Pressable
          onPress={onBack}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => ({
            alignSelf: "flex-start",
            flexDirection: "row",
            alignItems: "center",
            gap: 2,
            paddingVertical: 6,
            marginLeft: -4,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <AppSymbol name={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }} color={SOFT} size={20} />
          <Text style={{ color: SOFT, fontSize: 14, fontWeight: "500" }}>Back</Text>
        </Pressable>
        <Text accessibilityRole="header" style={{ color: INK, fontSize: 24, fontWeight: "700", marginTop: 6 }}>
          Chips & captain
        </Text>
        <Text style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>{`${eventName}, for your current lineup`}</Text>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + FOOTER_HEIGHT + 28 }}>
        <Heading first hint="Ranked by Skippr's own estimate, not an FPL figure (how it works is below)">
          Captain
        </Heading>
        <Group>
          {advice.captains.map((option, index) => (
            <View key={option.row.id}>
              {index > 0 && <Divider />}
              <View
                accessible
                accessibilityLabel={`${index + 1}. ${option.row.name}, ${option.row.team}. ${option.reasons.join(". ")}`}
                style={{ paddingHorizontal: 14, paddingVertical: 13 }}
              >
              {/* Top: avatar, name and estimate. Below: the reasons, across
                  the card's full width. */}
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <PlayerArt team={option.row.team} size={40} goalkeeper={option.row.type === 1} />
                <View style={{ flex: 1 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Text numberOfLines={1} style={{ flexShrink: 1, color: INK, fontSize: 15, fontWeight: "600" }}>
                      {option.row.name}
                    </Text>
                    {index === 0 && (
                      <View style={{ paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, backgroundColor: THEME.accentSoft }}>
                        <Text style={{ color: THEME.accent, fontSize: 10.5, fontWeight: "600" }}>Highest estimate</Text>
                      </View>
                    )}
                    {option.row.cap && (
                      <View style={{ width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: "#f2c14e" }}>
                        <Text style={{ color: THEME.onAccent, fontSize: 10, fontWeight: "800" }}>C</Text>
                      </View>
                    )}
                  </View>
                  <Text numberOfLines={1} style={{ color: MUTED, fontSize: 12, marginTop: 2 }}>
                    {option.row.team}
                  </Text>
                </View>
                <View style={{ alignItems: "flex-end" }}>
                  <Text style={{ color: index === 0 ? THEME.accent : INK, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] }}>
                    {option.expected.toFixed(1)}
                  </Text>
                  <Text style={{ color: MUTED, fontSize: 10, letterSpacing: 1 }}>EST PTS</Text>
                </View>
              </View>
              <Reasons items={option.reasons} />
              </View>
            </View>
          ))}
        </Group>
        {!!current && !captainIsTop && (
          <Text style={{ color: MUTED, fontSize: 12.5, lineHeight: 18, marginTop: 8, marginLeft: 2 }}>
            {`Your captain now is ${current.row.name} (${current.expected.toFixed(1)} estimated points). If you decide to switch, the armband can be moved on the Lineup page.`}
          </Text>
        )}
        {captainIsTop && (
          <Text style={{ color: MUTED, fontSize: 12.5, lineHeight: 18, marginTop: 8, marginLeft: 2 }}>
            Your captain already has the highest estimate in your lineup.
          </Text>
        )}

        <Heading hint="We look at every week until each chip runs out and tell you whether to use it now or wait. It's based on your current team, so it can change after transfers.">Chips</Heading>
        <Group>
          {advice.chips.map((chip, index) => (
            <View key={chip.key}>
              {index > 0 && <Divider />}
              <ChipRow chip={chip} event={event} />
            </View>
          ))}
        </Group>

        <View
          style={{
            flexDirection: "row",
            gap: 8,
            marginTop: 20,
            padding: 12,
            borderRadius: 12,
            backgroundColor: "rgba(255, 255, 255, 0.04)",
          }}
        >
          <AppSymbol name={{ ios: "info.circle", android: "info", web: "info" }} color={MUTED} size={15} />
          <Text style={{ flex: 1, color: MUTED, fontSize: 12, lineHeight: 17 }}>
            {`Estimated points are Skippr's own calculation, not a figure from FPL: a player's level (his points per match this season, steadied by his price and the chances he creates, with recent form nudging it), adjusted for fixture difficulty, home or away and clean sheet chances, and scaled by his chance of playing${advice.formOnly ? " (season averages load with your next refresh; form alone is used until then)" : ""}. Weeks further ahead count a little less, as the squad and form will move on. It is a rule of thumb, not a forecast.

${DISCLAIMER}`}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}
