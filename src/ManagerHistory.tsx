import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, Easing, Modal, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import type { Gameweek, MemberSquad, PlayerFixture, Row } from "./fpl";
import { AppSymbol } from "./AppSymbol";
import { GameweekPicker } from "./GameweekPicker";
import { computeLive } from "./live";
import { clubsPlaying } from "./squadPlaying";
import { Pitch } from "./Pitch";
import { PointsBadge } from "./PointsBadge";
import { PlayerMatchSheet } from "./PlayerMatchSheet";
import { CameraIcon, SquadSnapshot } from "./SquadSnapshot";
import type { PlayerMatchTarget } from "./PlayerMatchSheet";
import { PITCH_PANEL, ScreenBackground, THEME } from "./theme";
import { loadEstimateSnapshot } from "./estimateSnapshots";
import { rebuildEstimates } from "./estimateRebuild";
import { follow, unfollow, useFollowing } from "./following";
import { FollowButton } from "./FollowingPage";
import { useAnimatedValue } from "./useAnimatedValue";
import { loadTopAverages } from "./topAverages";
import type { TopAverages } from "./topAverages";

type Props = {
  title: string;
  managerName: string;
  entry: number;
  gameweeks: Gameweek[];
  selectedEvent: number;
  data: MemberSquad | null;
  loading: boolean;
  error: string;
  showBlankSquadOnError?: boolean;
  fixturesByTeam?: Record<number, PlayerFixture[]>;
  onBack: () => void;
  onSelectEvent: (event: number) => void;
  // Opens another team's page (the gameweek's highest scorer).
  onViewEntry?: (entry: number, event: number) => void;
  // Pull down to reload this gameweek.
  refreshing?: boolean;
  onRefresh?: () => void;
  // The signed-in user's team: on its own page, a line compares the
  // estimates saved before the deadline with the points scored.
  ownEntry?: number;
};

// How accurate Skippr's estimates were for the players who counted: the
// share whose points came within 2 of the estimate (each player checked on
// his own, so one big miss can't hide behind another's surprise). Uses the
// estimates saved before the deadline, or rebuilt ones. Shown once the
// gameweek is over, and only when most of the players have an estimate.
function EstimateCheck({
  counted,
  estimates,
  finished,
}: {
  counted: { id: number; points: number }[];
  estimates: Record<number, number>;
  finished: boolean;
}) {
  const matched = counted.filter((pick) => estimates[pick.id] != null);
  if (!finished || matched.length < 8) return null;
  const close = matched.filter((pick) => Math.abs(estimates[pick.id] - pick.points) <= 2).length;
  const percent = Math.round((100 * close) / matched.length);
  return (
    <View
      accessible
      accessibilityLabel={`Skippr's estimates were ${percent}% accurate this gameweek: within 2 points for ${close} of your ${matched.length} players.`}
      style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}
    >
      <AppSymbol name={{ ios: "sparkles", android: "auto_awesome", web: "auto_awesome" }} color="#f2c14e" size={12} />
      <Text numberOfLines={1} style={{ flexShrink: 1, color: THEME.muted, fontSize: 11 }}>
        {"Skippr's estimates were "}
        <Text style={{ color: THEME.ink, fontWeight: "700" }}>{`${percent}% accurate`}</Text>
        {" this gameweek"}
      </Text>
    </View>
  );
}

// The estimate accuracy line on the user's own Points page (EstimateCheck).
// Hidden for now, to be revealed later: set to true to show it again. The
// estimates keep being saved before each deadline (index.tsx) meanwhile.
const SHOW_ESTIMATE_ACCURACY = false;

const GREEN = THEME.accent;
const DARK_GREEN = THEME.bg;

// Small status lines under the points badge.
// Between the points card and the lines under it.
const STATUS_GAP = 4;

const STATUS_TEXT = {
  color: THEME.soft,
  fontSize: 8.5,
  fontWeight: "800" as const,
  backgroundColor: "rgba(11, 16, 32, 0.88)",
  borderRadius: 7,
  paddingHorizontal: 6,
  paddingVertical: 1.5,
  overflow: "hidden" as const,
};

type Size = { width: number; height: number };
// A measured size, kept as the same object when it hasn't really changed (so
// measuring doesn't re-render forever).
const sameSize = (current: Size | null, next: Size): Size => {
  const rounded = { width: Math.ceil(next.width), height: Math.ceil(next.height) };
  return current && current.width === rounded.width && current.height === rounded.height ? current : rounded;
};

const CHIP_LABELS: Record<string, string> = {
  wildcard: "Wildcard",
  freehit: "Free Hit",
  bboost: "Bench Boost",
  "3xc": "Triple Captain",
};

export function ManagerHistory({
  title,
  managerName,
  entry,
  gameweeks,
  selectedEvent,
  data,
  loading,
  error,
  showBlankSquadOnError = false,
  fixturesByTeam,
  onBack,
  onSelectEvent,
  onViewEntry,
  refreshing = false,
  onRefresh,
  ownEntry,
}: Props) {
  const insets = useSafeAreaInsets();
  const [pickerOpen, setPickerOpen] = useState(false);
  // The points card and the average/highest card both take the larger
  // width and height of the two, so they match and neither clips. Their
  // natural sizes come from hidden copies drawn without that shared size:
  // measuring the cards on screen fed each one's grown size back into the
  // shared size, and on phones whose pixels don't fall on whole points the
  // rounding added a point every time, so both grew without end.
  const [badgeSize, setBadgeSize] = useState<Size | null>(null);
  const [snapshotOpen, setSnapshotOpen] = useState(false);
  // The player whose match is open (tapped on the pitch).
  const [openPlayer, setOpenPlayer] = useState<PlayerMatchTarget | null>(null);
  const ownData = data?.entry === entry ? data : null;
  // Another team opened on this page (the gameweek's highest score, or Back
  // to the one before): its pitch slides in gently instead of swapping at
  // once. The native driver keeps it smooth while the new squad draws.
  const enter = useAnimatedValue(1);
  const shownEntry = useRef(entry);
  useEffect(() => {
    if (shownEntry.current === entry) return;
    shownEntry.current = entry;
    enter.setValue(0);
    Animated.timing(enter, {
      toValue: 1,
      duration: 260,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [entry, enter]);
  const [estimates, setEstimates] = useState<{ key: string; est: Record<number, number> | null } | null>(null);
  // While another gameweek loads, keep the previous one on screen (dimmed)
  // instead of blanking the pitch and popping the new one in.
  const stale = !!ownData && ownData.event !== selectedEvent;
  const currentData = ownData && (!stale || loading) ? ownData : null;
  const shownEvent = currentData?.event ?? selectedEvent;
  const selectedGwData = gameweeks.find((gw) => gw.id === shownEvent);
  const isLive = Boolean(selectedGwData?.isCurrent && !selectedGwData.finished);
  const isOwnTeam = ownEntry != null && ownEntry === entry;
  // Another manager's team can be followed (see the Following page).
  const following = useFollowing();
  const isFollowed = following.some((team) => team.entry === entry);
  const estimateKey = `${entry}:${shownEvent}`;
  // The estimates saved before the deadline; for a gameweek without them
  // (played before saving began, or the app wasn't opened in time), rebuilt
  // from the players' match histories as they stood at the deadline.
  const deadline = selectedGwData?.deadlineTime ?? null;
  const squadPlayers = currentData && currentData.event === shownEvent ? currentData.picks : null;
  const squadKey = squadPlayers?.map((pick) => pick.id).join(",") ?? "";
  useEffect(() => {
    if (!SHOW_ESTIMATE_ACCURACY || !isOwnTeam || !squadPlayers) return;
    let active = true;
    loadEstimateSnapshot(entry, shownEvent)
      .then((saved) =>
        saved ??
        (deadline
          ? rebuildEstimates(
              squadPlayers.map((pick) => ({ id: pick.id, type: pick.elementType, teamId: pick.teamId })),
              shownEvent,
              deadline,
              fixturesByTeam ?? {},
            )
          : null),
      )
      .then((est) => {
        if (active) setEstimates({ key: estimateKey, est });
      });
    return () => {
      active = false;
    };
    // `squadKey` stands for `squadPlayers`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwnTeam, entry, shownEvent, estimateKey, squadKey, deadline, fixturesByTeam]);
  const shownEstimates = isOwnTeam && estimates?.key === estimateKey ? estimates.est : null;
  // Projected auto-subs and the armband, as FPL will
  // settle them. For a finished gameweek these match what FPL applied.
  const live = currentData
    ? computeLive(currentData.picks, currentData.fixtures ?? [], currentData.chip)
    : null;
  // The two cards match each other only; the lines under the points card
  // hang below it (they used to stretch the left card to the whole column,
  // which made both cards tall during a gameweek).
  // The points card stays invisible until measured, so it appears at its
  // size instead of resizing on screen.
  const cardsSized = !!badgeSize;
  const picks: Row[] =
    live?.picks.map((pick) => {
      // Bench players show their own points; only counted ones are multiplied.
      const shownMultiplier = Math.max(1, pick.effectiveMultiplier);
      return {
        id: pick.id,
        pos: pick.position,
        name: pick.name,
        team: pick.team,
        teamId: pick.teamId,
        type: pick.elementType,
        cap: pick.captain || !!pick.actingCaptain,
        vice: pick.viceCaptain && !pick.actingCaptain,
        multiplier: pick.effectiveMultiplier,
        minutes: pick.minutes,
        sell: 0,
        buy: 0,
        displayPoints: pick.livePoints * shownMultiplier,
        formMood: pick.formMood,
        fixtures: fixturesByTeam?.[pick.teamId] ?? [],
        autoSub: pick.autoSub,
        provisionalBonus: pick.provisionalBonus,
        matchStarted: (currentData?.fixtures ?? []).some(
          (fixture) => fixture.started && (fixture.teamH === pick.teamId || fixture.teamA === pick.teamId),
        ),
      };
    }) ?? [];
  // For finished gameweeks FPL's own figure is authoritative; while one is in
  // play its total lags, so use the live calculation.
  const totalPts =
    selectedGwData?.finished && currentData?.history.points != null
      ? currentData.history.points
      : (live?.total ?? 0);
  const latestEvent = gameweeks.filter((gw) => gw.finished || gw.isCurrent).pop()?.id;
  // The top 5%, 10% and 20%'s average (estimated, see topAverages.ts): only
  // for the latest gameweek, the only one FPL's rank table holds scores for.
  const [topAverages, setTopAverages] = useState<{ event: number; value: TopAverages } | null>(null);
  const topEvent = latestEvent != null && shownEvent === latestEvent ? latestEvent : null;
  useEffect(() => {
    if (topEvent == null) return;
    let active = true;
    loadTopAverages(topEvent).then((value) => {
      if (active && value) setTopAverages({ event: topEvent, value });
    });
    return () => {
      active = false;
    };
  }, [topEvent]);
  const shownTops = topEvent != null && topAverages?.event === topEvent ? topAverages.value : null;
  const showBlankSquad =
    showBlankSquadOnError &&
    !loading &&
    error.includes("has not published") &&
    !currentData;
  const blankPicks: Row[] = Array.from({ length: 15 }, (_, index) => {
    const position = index + 1;
    const type =
      position === 1 || position === 12
        ? 1
        : position <= 5 || position === 13
          ? 2
          : position <= 8 || position === 14
            ? 3
            : 4;
    return {
      id: -position,
      pos: position,
      name: "",
      team: "",
      teamId: 0,
      type,
      cap: false,
      vice: false,
      sell: 0,
      buy: 0,
    };
  });

  return (
    <View style={{ flex: 1, backgroundColor: DARK_GREEN }}>
      <ScreenBackground />

      {/* Top Header Section */}
      <View
        style={{
          paddingTop: insets.top ? insets.top + 6 : 12,
          paddingHorizontal: 12,
          paddingBottom: 6,
          zIndex: 2,
        }}
      >
        {/* Row 1: Back Button & GW Selector Badge */}
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginBottom: 10,
          }}
        >
          <Pressable
            onPress={onBack}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 2,
              height: 34,
              marginLeft: -4,
              opacity: pressed ? 0.6 : 1,
            })}
          >
            <AppSymbol
              name={{ ios: "chevron.left", android: "chevron_left", web: "chevron_left" }}
              color={THEME.soft}
              size={20}
            />
            <Text style={{ color: THEME.soft, fontSize: 14, fontWeight: "500" }}>Back</Text>
          </Pressable>

          <View style={{ flex: 1 }} />
          {/* A picture of this gameweek's squad to share */}
          {!!currentData && !stale && (
            <Pressable
              onPress={() => {
                setOpenPlayer(null);
                setSnapshotOpen(true);
              }}
              disabled={snapshotOpen}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Share a picture of this squad"
              style={({ pressed }) => ({
                width: 34,
                height: 34,
                borderRadius: 17,
                marginRight: 8,
                alignItems: "center",
                justifyContent: "center",
                borderWidth: 1,
                borderColor: "rgba(255, 255, 255, 0.1)",
                backgroundColor: pressed ? THEME.surfaceRaised : THEME.surface,
              })}
            >
              <CameraIcon color={THEME.ink} size={16} />
            </Pressable>
          )}
          <Pressable
            onPress={() => setPickerOpen(true)}
            disabled={gameweeks.length === 0}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={`Gameweek ${selectedEvent}. Change gameweek`}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 4,
              height: 34,
              borderRadius: 17,
              paddingLeft: 14,
              paddingRight: 10,
              borderWidth: 1,
              borderColor: "rgba(255, 255, 255, 0.1)",
              backgroundColor: pressed ? THEME.surfaceRaised : THEME.surface,
            })}
          >
            <Text style={{ color: THEME.soft, fontSize: 13.5, fontWeight: "600", fontVariant: ["tabular-nums"] }}>
              {`GW ${selectedEvent}`}
            </Text>
            <AppSymbol
              name={{ ios: "chevron.down", android: "expand_more", web: "expand_more" }}
              color={THEME.muted}
              size={18}
            />
          </Pressable>
        </View>

        {/* Row 2: Team Name with Green Accent Bar & Manager Name. The chip
            beside it is shorter than the name's own line, so playing one
            never makes the header taller. */}
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Text
              accessibilityRole="header"
              numberOfLines={1}
              // Quieter than the pitch and the points: the page is about those.
              style={{ color: THEME.soft, fontSize: 15.5, fontWeight: "600" }}
            >
              {title}
            </Text>
            {!!managerName && (
              <Text
                numberOfLines={1}
                style={{ color: THEME.muted, fontSize: 12, marginTop: 1 }}
              >
                {managerName}
              </Text>
            )}
          </View>
          {!isOwnTeam && ownEntry != null && (
            <View style={{ marginLeft: 10 }}>
              <FollowButton
                followed={isFollowed}
                onPress={() =>
                  isFollowed ? unfollow(entry) : follow({ entry, teamName: title, managerName })
                }
              />
            </View>
          )}
          {/* The chip played this gameweek: here in the header, clear of the
              players on the pitch. */}
          {!!currentData?.chip && (
            <View
              accessible
              accessibilityLabel={`Chip played: ${CHIP_LABELS[currentData.chip] ?? currentData.chip}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                gap: 5,
                marginLeft: 10,
                paddingHorizontal: 8,
                height: 20,
                borderRadius: 10,
                backgroundColor: "rgba(255, 255, 255, 0.05)",
                borderWidth: 1,
                borderColor: "rgba(255, 255, 255, 0.1)",
              }}
            >
              <View style={{ width: 5, height: 5, borderRadius: 2.5, backgroundColor: THEME.accent, opacity: 0.7 }} />
              <Text style={{ color: THEME.soft, fontWeight: "700", fontSize: 10, letterSpacing: 0.3, includeFontPadding: false }}>
                {CHIP_LABELS[currentData.chip] ?? currentData.chip}
              </Text>
            </View>
          )}
        </View>
        {SHOW_ESTIMATE_ACCURACY && !!shownEstimates && !!live && !stale && (
          <EstimateCheck
            counted={live.picks
              .filter((pick) => pick.effectiveMultiplier > 0)
              .map((pick) => ({ id: pick.id, points: pick.livePoints }))}
            estimates={shownEstimates}
            finished={Boolean(selectedGwData?.finished)}
          />
        )}
        {/* The gameweek across all of FPL: average, highest (opens that
            team) and this team's rank for the week. Above the pitch, so the
            pitch holds only this team's own points. */}
        {!!selectedGwData && (
          <View style={{ marginTop: 8 }}>
            <GameweekStats
              event={selectedGwData.id}
              gameweekRank={!stale ? (currentData?.history.rank ?? null) : null}
              tops={shownTops}
              average={selectedGwData.averageScore ?? null}
              highest={selectedGwData.highestScore ?? null}
              onOpenHighest={
                onViewEntry && selectedGwData.highestEntry && selectedGwData.highestEntry !== entry
                  ? () => onViewEntry(selectedGwData.highestEntry as number, selectedGwData.id)
                  : undefined
              }
            />
          </View>
        )}
      </View>

      <PlayerMatchSheet player={openPlayer} event={shownEvent} onClose={() => setOpenPlayer(null)} />

      <GameweekPicker
        visible={pickerOpen}
        gameweeks={gameweeks.filter((gw) => gw.finished || gw.isCurrent)}
        selected={selectedEvent}
        onSelect={onSelectEvent}
        onClose={() => setPickerOpen(false)}
      />

      {/* Main Pitch View with Top-Right Points Overlay or Empty State. It
          fits the screen and doesn't scroll, but a pull down reloads it. */}
      <Animated.View
        style={{
          flex: 1,
          opacity: enter,
          transform: [{ translateX: enter.interpolate({ inputRange: [0, 1], outputRange: [28, 0] }) }],
        }}
      >
      <ScrollView
        style={{ flex: 1 }}
        scrollEnabled={!!onRefresh}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          width: "100%",
          paddingBottom: insets.bottom + 62,
          justifyContent: !loading && !currentData && !showBlankSquad ? "center" : "flex-start",
          position: "relative",
        }}
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[GREEN]}
              tintColor={GREEN}
              progressBackgroundColor={THEME.surfaceRaised}
            />
          ) : undefined
        }
      >
        {loading && !currentData && (
          <ActivityIndicator color={GREEN} style={{ marginTop: 28 }} />
        )}

        {currentData || showBlankSquad ? (
          <View style={{ flex: 1, width: "100%" }}>
          <View style={{ flex: 1, width: "100%", opacity: stale ? 0.4 : 1 }}>
          <Pitch
            picks={currentData ? picks : blankPicks}
            selectedGw={shownEvent}
            selectedPos={null}
            layoutId="points"
            // Bench Boost played: the bench counts (not dimmed, no
            // "Substitutes" label).
            benchBoost={currentData?.chip === "bboost"}
            onPress={
              currentData
                ? (row) =>
                    setOpenPlayer({
                      id: row.id,
                      name: row.name,
                      team: row.team,
                      teamId: row.teamId,
                      type: row.type,
                      multiplier: row.multiplier ?? 1,
                      captain: row.cap,
                    })
                : undefined
            }
            overlay={
              <>
                {/* Hidden copies of the two cards at their natural size, for
                    measuring only (see badgeSize). */}
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={{ position: "absolute", top: 0, left: 0, opacity: 0, alignItems: "flex-start" }}
                >
                  <View
                    onLayout={(event) => {
                      const layout = event.nativeEvent.layout;
                      setBadgeSize((size) => sameSize(size, layout));
                    }}
                  >
                    <PointsBadge gameweek={shownEvent} points={currentData ? totalPts : null} live={isLive} />
                  </View>
                </View>
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", top: 8, right: 8, zIndex: 10, opacity: cardsSized ? 1 : 0 }}
                >
                  <PointsBadge
                    gameweek={shownEvent}
                    points={currentData ? totalPts : null}
                    live={isLive}
                    // Pulses only while one of this team's players has a match on.
                    blink={!!currentData && clubsPlaying(picks.map((pick) => pick.teamId), currentData.fixtures ?? [])}
                  />
                  {currentData && (currentData.history.transferCost ?? 0) > 0 && (
                    <View style={{ marginTop: STATUS_GAP, alignSelf: "flex-end" }}>
                      <Text style={[STATUS_TEXT, { color: "#ff8a9c" }]}>
                        {`−${currentData.history.transferCost} hit`}
                      </Text>
                    </View>
                  )}
                </View>
                {/* Top left, while the gameweek is on: how many of this
                    team's players still have to play. */}
                {isLive && !!live && (
                  <View
                    pointerEvents="none"
                    style={{ position: "absolute", top: 8, left: 8, zIndex: 10, opacity: cardsSized ? 1 : 0 }}
                  >
                    <StillToPlayCard count={live.stillToPlay} height={badgeSize?.height ?? null} />
                  </View>
                )}
              </>
            }
          />
          </View>
          {stale && (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                right: 0,
                bottom: 0,
                left: 0,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <ActivityIndicator
                color={GREEN}
                size="large"
                accessibilityLabel={`Loading gameweek ${selectedEvent}`}
              />
            </View>
          )}
          </View>
        ) : !loading ? (
          <View style={{ alignItems: "center", justifyContent: "center", paddingHorizontal: 24 }}>
            <Text
              style={{
                color: THEME.muted,
                fontSize: 14,
                fontWeight: "600",
                textAlign: "center",
                lineHeight: 20,
              }}
            >
              No past gameweek history available.
            </Text>
          </View>
        ) : null}
      </ScrollView>
      </Animated.View>

      {snapshotOpen && currentData && (
        <SquadSnapshot
          picks={picks}
          selectedGw={shownEvent}
          showPrice={false}
          gameweekName={selectedGwData?.name ?? `Gameweek ${shownEvent}`}
          chip={currentData.chip}
          points={totalPts}
          manager={{
            teamName: title,
            managerName,
            overallRank: currentData.history.overallRank ?? null,
          }}
          onDone={() => setSnapshotOpen(false)}
        />
      )}
    </View>
  );
}


// Top left of the pitch while the gameweek is on: how many of this team's
// players still have to play. Built like the points card in the other corner
// (same panel, layout and height): label, number, accent line, caption.
function StillToPlayCard({ count, height }: { count: number; height: number | null }) {
  const done = count <= 0;
  return (
    <View
      accessible
      accessibilityLabel={done ? "All players have played" : `${count} ${count === 1 ? "player" : "players"} still to play`}
      style={{
        minWidth: 44,
        minHeight: height ?? undefined,
        paddingHorizontal: 9,
        paddingTop: 7,
        paddingBottom: 7,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        ...PITCH_PANEL,
        shadowColor: "#000",
        shadowOpacity: 0.4,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
        elevation: 8,
      }}
    >
      <Text
        maxFontSizeMultiplier={1.2}
        style={{ color: THEME.accent, fontSize: 7, fontWeight: "600", letterSpacing: 1.4, includeFontPadding: false }}
      >
        PLAYERS
      </Text>
      <Text
        maxFontSizeMultiplier={1.2}
        style={{
          // Nobody left: a plain 0, dimmed, as the gameweek's done for this team.
          color: done ? THEME.muted : "#ffd400",
          fontSize: 18,
          lineHeight: 21,
          fontWeight: "700",
          marginTop: 4,
          fontVariant: ["tabular-nums"],
          includeFontPadding: false,
        }}
      >
        {done ? "0" : String(count)}
      </Text>
      <View style={{ width: 12, height: 2, borderRadius: 1, backgroundColor: THEME.accent, marginTop: 4 }} />
      <Text
        maxFontSizeMultiplier={1.2}
        style={{
          color: THEME.soft,
          fontSize: 6.5,
          fontWeight: "600",
          letterSpacing: 1.3,
          marginTop: 4,
          includeFontPadding: false,
        }}
      >
        TO PLAY
      </Text>
    </View>
  );
}

// The gameweek across all FPL teams, in a bar above the pitch styled like
// Home's summary bar: the average, the highest (tapping it opens that team)
// and, for the latest gameweek, the top 5/10/20%'s average (estimated).
function StripLabel({ children, color = THEME.muted }: { children: string; color?: string }) {
  return (
    <Text
      numberOfLines={1}
      // Never "…": a label that doesn't fit shrinks a little instead, and is
      // never the part that gives way (the figure beside it shrinks first).
      adjustsFontSizeToFit
      minimumFontScale={0.75}
      ellipsizeMode="clip"
      maxFontSizeMultiplier={1.15}
      style={{ flexShrink: 0, color, fontSize: 8, fontWeight: "800", letterSpacing: 0.3, includeFontPadding: false }}
    >
      {children}
    </Text>
  );
}

function StripValue({ children, color = THEME.soft }: { children: string; color?: string }) {
  return (
    <Text
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      ellipsizeMode="clip"
      maxFontSizeMultiplier={1.15}
      style={{ flexShrink: 1, color, fontSize: 13.5, lineHeight: 17, fontWeight: "700", fontVariant: ["tabular-nums"], includeFontPadding: false }}
    >
      {children}
    </Text>
  );
}

// A rank, easy to take in (as on Home): 1.2M, 523k; below 10,000 in full.
const shortRank = (rank: number) =>
  rank >= 1_000_000
    ? `${(rank / 1_000_000).toFixed(rank >= 10_000_000 ? 1 : 2).replace(/\.?0+$/, "")}M`
    : rank >= 10_000
      ? `${Math.round(rank / 1000)}k`
      : rank.toLocaleString("en-US");

// On a cell that can be tapped: an arrow in a soft green, a hint of the
// accent so it reads as tappable without drawing the eye from the pitch.
function TapHint() {
  return (
    <AppSymbol
      name={{ ios: "chevron.right", android: "chevron_right", web: "chevron_right" }}
      color="rgba(0, 217, 130, 0.7)"
      size={15}
      heavy
    />
  );
}

const StripDivider = () => <View style={{ width: 1, marginVertical: 7, backgroundColor: "rgba(255, 255, 255, 0.12)" }} />;

function GameweekStats({
  event,
  gameweekRank = null,
  tops = null,
  average,
  highest,
  onOpenHighest,
}: {
  event: number;
  // This team's rank for the gameweek alone, by its points that week (FPL's
  // figure; the season's overall rank is on Home).
  gameweekRank?: number | null;
  // The top 5%, 10% and 20%'s average (estimated), when known.
  tops?: TopAverages | null;
  average: number | null;
  highest: number | null;
  onOpenHighest?: () => void;
}) {
  // FPL reports 0 before a gameweek has scores.
  const avg = average != null && average > 0 ? String(average) : "—";
  const top = highest != null && highest > 0 ? String(highest) : "—";
  const canOpen = !!onOpenHighest && top !== "—";
  const [topsOpen, setTopsOpen] = useState(false);
  // Narrow cells, so all five fit across the narrowest phones.
  // One line per cell: the label, then its figure.
  const cell = { flex: 1, justifyContent: "center" as const, paddingHorizontal: 8, paddingVertical: 4 };
  const line = { flex: 1, flexDirection: "row" as const, alignItems: "center" as const, gap: 5, minWidth: 0 };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "stretch",
        minHeight: 32,
        borderRadius: 10,
        // A light panel, quieter than Home's summary bar: here the pitch
        // and the points card come first.
        backgroundColor: "rgba(255, 255, 255, 0.03)",
        borderWidth: 1,
        borderColor: THEME.line,
        overflow: "hidden",
      }}
    >
      {/* Tapping the average (when known) shows the top 5%, 10% and 20%'s
          average in a small popup. */}
      <Pressable
        onPress={() => setTopsOpen(true)}
        disabled={!tops}
        accessibilityRole={tops ? "button" : undefined}
        accessibilityLabel={`Gameweek ${event} average score: ${avg === "—" ? "not available yet" : `${avg} points`}`}
        accessibilityHint={tops ? "Shows the top 5, 10 and 20 percent's average" : undefined}
        android_ripple={{ color: "rgba(255, 255, 255, 0.06)" }}
        style={({ pressed }) => ({
          ...cell,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: pressed ? "rgba(255, 255, 255, 0.05)" : "transparent",
        })}
      >
        <View style={line}>
          <StripLabel>{`GW ${event} AVG`}</StripLabel>
          <StripValue>{avg}</StripValue>
        </View>
        {!!tops && (
          <TapHint />
        )}
      </Pressable>
      <StripDivider />
      <Pressable
        onPress={onOpenHighest}
        disabled={!canOpen}
        accessibilityRole={canOpen ? "button" : undefined}
        accessibilityLabel={`Highest score: ${top === "—" ? "not available yet" : `${top} points`}`}
        accessibilityHint={canOpen ? "Shows the team that scored it" : undefined}
        android_ripple={{ color: "rgba(255, 255, 255, 0.06)" }}
        style={({ pressed }) => ({
          ...cell,
          flexDirection: "row",
          alignItems: "center",
          backgroundColor: pressed ? "rgba(255, 255, 255, 0.05)" : "transparent",
        })}
      >
        <View style={line}>
          <StripLabel>HIGHEST</StripLabel>
          <StripValue>{top}</StripValue>
        </View>
        {canOpen && (
          <TapHint />
        )}
      </Pressable>
      <StripDivider />
      {/* This team's rank for the gameweek's points alone: 1.2M, 523k;
          below 10,000 in full. */}
      <View
        accessible
        accessibilityLabel={
          gameweekRank
            ? `Rank for gameweek ${event} points: ${gameweekRank}`
            : "Gameweek rank not available yet"
        }
        style={[cell, line, { flex: 1.25 }]}
      >
        <StripLabel>{`GW ${event} RANK`}</StripLabel>
        <StripValue>{gameweekRank ? shortRank(gameweekRank) : "—"}</StripValue>
      </View>
      <Modal visible={topsOpen && !!tops} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setTopsOpen(false)}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={() => setTopsOpen(false)}
          style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32, backgroundColor: "rgba(3, 5, 12, 0.6)" }}
        >
          {!!tops && (
            <Pressable
              onPress={() => {}}
              accessibilityViewIsModal
              style={{
                width: "100%",
                maxWidth: 300,
                padding: 16,
                borderRadius: 16,
                backgroundColor: THEME.surfaceRaised,
                borderWidth: 1,
                borderColor: "rgba(255, 255, 255, 0.08)",
              }}
            >
              <Text accessibilityRole="header" style={{ color: THEME.ink, fontSize: 15, fontWeight: "700" }}>
                {`GW ${event} averages`}
              </Text>
              <Text style={{ color: THEME.muted, fontSize: 11.5, marginTop: 2, marginBottom: 10 }}>
                {"By overall rank. Top shares are estimated from a sample of FPL's rankings."}
              </Text>
              {(
                [
                  ["All managers", avg],
                  ["Top 5%", String(tops.top5)],
                  ["Top 10%", String(tops.top10)],
                  ["Top 20%", String(tops.top20)],
                ] as const
              ).map(([name, score], index) => (
                <View
                  key={name}
                  accessible
                  accessibilityLabel={`${name}: ${score} points`}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    paddingVertical: 9,
                    borderTopWidth: index === 0 ? 0 : 1,
                    borderTopColor: THEME.line,
                  }}
                >
                  <Text style={{ flex: 1, color: THEME.soft, fontSize: 13.5 }}>{name}</Text>
                  <Text style={{ color: THEME.ink, fontSize: 15, fontWeight: "800", fontVariant: ["tabular-nums"] }}>{score}</Text>
                </View>
              ))}
              <Pressable
                onPress={() => setTopsOpen(false)}
                accessibilityRole="button"
                style={({ pressed }) => ({
                  marginTop: 10,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: pressed ? THEME.surface : "rgba(255, 255, 255, 0.06)",
                })}
              >
                <Text style={{ color: THEME.ink, fontSize: 13.5, fontWeight: "700" }}>Close</Text>
              </Pressable>
            </Pressable>
          )}
        </Pressable>
      </Modal>
    </View>
  );
}
