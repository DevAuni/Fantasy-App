import { useEffect, useRef, useState } from "react";
import { Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import { leagueCategory } from "./fpl";
import type {
  FplLeague,
  Gameweek,
  H2hMatch,
  LeagueCategory,
  LeagueStanding,
  LeagueStandings,
  LeagueType,
} from "./fpl";
import { AppSymbol } from "./AppSymbol";
import { LeagueCard } from "./LeagueCard";
import { LeagueDetails, LeagueDetailsHeader } from "./LeagueDetails";
import { FadeIn } from "./FadeIn";
import { FplCupCard } from "./FplCupCard";
import { THEME } from "./theme";
import { Button, Divider, Field, Group, LEAGUE_UI as UI } from "./leagueUi";
import { DraggableList } from "./DraggableList";
import { applyLeagueOrder, leagueKey as orderKey, loadLeagueOrder, moveLeague, saveLeagueOrder } from "./leagueOrder";

const LEAGUE_SECTIONS: { category: LeagueCategory; title: string; hint: string }[] = [
  { category: "classic", title: "Classic", hint: "Ranked by total points" },
  { category: "h2h", title: "Head-to-Head", hint: "A match against another manager each gameweek" },
  { category: "general", title: "General", hint: "Overall, country, club and gameweek leagues" },
];

type Props = {
  leagues: FplLeague[];
  selectedLeague: FplLeague | null;
  standings: LeagueStandings | null;
  h2hMatches: H2hMatch[];
  h2hEvent: number | null;
  h2hLoading: boolean;
  userStanding: LeagueStanding | null;
  userTotalPoints: number | null;
  liveEventId: number | null;
  liveEventPoints: number | null;
  onSelectH2hEvent: (league: FplLeague, event: number) => void;
  onCloseLeague: () => void;
  loading: boolean;
  error: string;
  gameweeks: Gameweek[];
  userEntryId?: number;
  onSelectLeague: (league: FplLeague, page?: number) => void;
  onJoin: (code: string) => void;
  onCreate: (
    name: string,
    type: LeagueType,
    startEvent?: number,
    knockoutRounds?: number,
    maxEntries?: number,
  ) => void;
  inviteCode: string | null;
  onGetInviteCode: (league: FplLeague) => void;
  onViewMember: (entry: number, event: number, teamName?: string, managerName?: string) => void;
  successSignal?: number;
  // Pull down to refresh the leagues and the open league.
  refreshing?: boolean;
  onRefresh?: () => void;
  // Bumped on each pull: the live tables reload too.
  refreshSignal?: number;
};

const KNOCKOUT_OPTIONS = [
  { rounds: 1, label: "1 round", detail: "Top 2 teams, final in GW 38" },
  { rounds: 2, label: "2 rounds", detail: "Top 4 teams, semi-finals and final in GW 37–38" },
  { rounds: 3, label: "3 rounds", detail: "Top 8 teams, quarter-finals to final in GW 36–38" },
];

// A field that opens a short list of choices below it.
function Picker<T extends string | number>({
  label,
  value,
  open,
  onToggle,
  options,
  onSelect,
  hint,
}: {
  label: string;
  value: string;
  open: boolean;
  onToggle: () => void;
  options: { value: T; label: string; detail?: string }[];
  onSelect: (value: T) => void;
  hint?: string;
}) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ color: UI.soft, fontSize: 12.5, fontWeight: "600", marginBottom: 6 }}>{label}</Text>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${value}`}
        accessibilityState={{ expanded: open }}
        style={{
          height: 44,
          paddingHorizontal: 12,
          borderRadius: 10,
          backgroundColor: "rgba(255, 255, 255, 0.04)",
          borderWidth: 1,
          borderColor: open ? UI.soft : "rgba(255, 255, 255, 0.12)",
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <Text style={{ color: UI.ink, fontSize: 14 }}>{value}</Text>
        <AppSymbol
          name={
            open
              ? { ios: "chevron.up", android: "expand_less", web: "expand_less" }
              : { ios: "chevron.down", android: "expand_more", web: "expand_more" }
          }
          color={UI.muted}
          size={18}
        />
      </Pressable>
      {open && (
        <View
          style={{
            marginTop: 6,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.12)",
            backgroundColor: THEME.surfaceRaised,
            maxHeight: 220,
            overflow: "hidden",
          }}
        >
          <ScrollView nestedScrollEnabled>
            {options.map((option, index) => {
              const selected = option.label === value;
              return (
                <View key={String(option.value)}>
                  {index > 0 && <Divider inset={12} />}
                  <Pressable
                    onPress={() => onSelect(option.value)}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    style={({ pressed }) => ({
                      paddingHorizontal: 12,
                      paddingVertical: 11,
                      flexDirection: "row",
                      alignItems: "center",
                      backgroundColor: pressed ? UI.pressed : "transparent",
                    })}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: UI.ink, fontSize: 14, fontWeight: selected ? "600" : "400" }}>
                        {option.label}
                      </Text>
                      {!!option.detail && <Text style={{ color: UI.muted, fontSize: 12, marginTop: 1 }}>{option.detail}</Text>}
                    </View>
                    {selected && (
                      <AppSymbol name={{ ios: "checkmark", android: "check", web: "check" }} color={UI.good} size={16} />
                    )}
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}
      {!!hint && <Text style={{ color: UI.muted, fontSize: 11.5, lineHeight: 16, marginTop: 6 }}>{hint}</Text>}
    </View>
  );
}

export function LeagueHub({
  leagues,
  selectedLeague,
  standings,
  h2hMatches,
  h2hEvent,
  h2hLoading,
  userStanding,
  userTotalPoints,
  liveEventId,
  liveEventPoints,
  onSelectH2hEvent,
  onCloseLeague,
  loading,
  error,
  gameweeks,
  userEntryId,
  onSelectLeague,
  onJoin,
  onCreate,
  inviteCode,
  onGetInviteCode,
  onViewMember,
  successSignal,
  refreshing = false,
  onRefresh,
  refreshSignal = 0,
}: Props) {
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [leagueType, setLeagueType] = useState<LeagueType>("classic");

  const currentGw = gameweeks.find((gw) => gw.isCurrent)?.id ?? gameweeks[0]?.id ?? 1;
  const seasonGameweeks = Array.from({ length: 38 }, (_, i) => {
    const id = i + 1;
    const existing = gameweeks.find((gw) => gw.id === id);
    return existing ?? { id, name: `Gameweek ${id}`, finished: id < currentGw, isCurrent: id === currentGw };
  }).filter((gw) => !gw.finished || gw.isCurrent);

  const [scoringStartGw, setScoringStartGw] = useState<number>(seasonGameweeks[0]?.id ?? currentGw);
  const [maxPlayers, setMaxPlayers] = useState<string>("");
  const [knockoutRounds, setKnockoutRounds] = useState<number>(2);
  const [showGwDropdown, setShowGwDropdown] = useState(false);
  const [showKnockoutDropdown, setShowKnockoutDropdown] = useState(false);
  const [actionModal, setActionModal] = useState<"none" | "create" | "join">("none");
  const [showLeagueDetails, setShowLeagueDetails] = useState(false);
  const scrollViewRef = useRef<ScrollViewInstance>(null);
  // A league opens once its table has arrived (or the request has failed);
  // until then the list stays put and the tapped row shows a spinner.
  const leagueKey = selectedLeague ? `${selectedLeague.kind}-${selectedLeague.id}` : "";
  const firstReady = !!error || !!standings || !loading;
  // Once open, a league stays open while it loads another page.
  const [openFor, setOpenFor] = useState("");
  if (showLeagueDetails && !!selectedLeague && firstReady && openFor !== leagueKey) setOpenFor(leagueKey);
  const detailsReady = showLeagueDetails && !!selectedLeague && (firstReady || openFor === leagueKey);
  const openingLeague = showLeagueDetails && !detailsReady ? selectedLeague : null;

  // A join or create succeeded: close the form and clear it (while
  // rendering, rather than in an effect that would draw the old form once).
  const [handledSignal, setHandledSignal] = useState(successSignal);
  if (successSignal !== handledSignal) {
    setHandledSignal(successSignal);
    if (successSignal) {
      setActionModal("none");
      setCode("");
      setName("");
    }
  }

  // Jump to the top when a different league or standings page is shown, but
  // not when the same page is quietly refreshed in the background.
  const standingsLeagueId = standings?.league?.id;
  const standingsPage = standings?.standings?.page;
  useEffect(() => {
    if (standingsLeagueId == null) return;
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollTo({ y: 0, animated: true });
    }, 50);
    return () => clearTimeout(timer);
  }, [standingsLeagueId, standingsPage]);

  // Cancel on the Join / Create form: close it and clear what was typed.
  const closeForm = () => {
    setActionModal("none");
    setCode("");
    setName("");
    setShowGwDropdown(false);
    setShowKnockoutDropdown(false);
  };
  const closeDetails = () => {
    setShowLeagueDetails(false);
    setOpenFor("");
    onCloseLeague();
  };
  const openLeague = (league: FplLeague) => {
    setOpenFor("");
    setShowLeagueDetails(true);
    onSelectLeague(league);
  };
  // The league type shown. Until the user picks one, the first type they
  // have leagues in.
  const [category, setCategory] = useState<LeagueCategory | null>(null);
  const counts: Record<LeagueCategory, number> = { classic: 0, h2h: 0, general: 0 };
  for (const league of leagues) counts[leagueCategory(league)] += 1;
  const shownCategory =
    category ?? LEAGUE_SECTIONS.find((section) => counts[section.category] > 0)?.category ?? "classic";
  const activeSection = LEAGUE_SECTIONS.find((section) => section.category === shownCategory) ?? LEAGUE_SECTIONS[0];
  // The user's own order, kept on the device; holding and dragging a league
  // changes it.
  const [order, setOrder] = useState<string[]>([]);
  useEffect(() => {
    let active = true;
    loadLeagueOrder().then((saved) => active && setOrder(saved));
    return () => {
      active = false;
    };
  }, []);
  // A league is being dragged: the list mustn't scroll under the finger.
  const [dragging, setDragging] = useState(false);
  // Letting go of a dragged league mustn't also open it.
  const dragEndedAt = useRef(0);
  const onDragChange = (on: boolean) => {
    if (!on) dragEndedAt.current = Date.now();
    setDragging(on);
  };
  const tapLeague = (league: FplLeague) => {
    if (dragging || Date.now() - dragEndedAt.current < 400) return;
    openLeague(league);
  };
  const ordered = applyLeagueOrder(leagues, order);
  const leaguesIn = (kind: LeagueCategory) => ordered.filter((league) => leagueCategory(league) === kind);
  const shownLeagues = leaguesIn(shownCategory);
  const moveIn = (kind: LeagueCategory) => (from: number, to: number) => {
    const next = moveLeague(leagues, order, leaguesIn(kind), from, to);
    setOrder(next);
    saveLeagueOrder(next);
  };

  const knockout = KNOCKOUT_OPTIONS.find((option) => option.rounds === knockoutRounds) ?? KNOCKOUT_OPTIONS[1];

  return (
    <View style={{ flex: 1 }}>
      {/* Fixed at the top of the league list: Join / Create and the league
          type tabs stay put while the leagues scroll under them. */}
      {!detailsReady && (
        <View style={{ paddingHorizontal: 16, paddingTop: 14 }}>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Button
              label="Join a league"
              active={actionModal === "join"}
              onPress={() => setActionModal(actionModal === "join" ? "none" : "join")}
            />
            <Button
              label="Create a league"
              active={actionModal === "create"}
              onPress={() => setActionModal(actionModal === "create" ? "none" : "create")}
            />
          </View>
          {leagues.length > 0 && (
            <>
              {/* One type of league at a time; the tabs switch between them.
                  On a raised bar across the full width, so they're seen as
                  the way to the other leagues. */}
              <View
                accessibilityRole="tablist"
                style={{
                  flexDirection: "row",
                  marginTop: 16,
                  borderRadius: 12,
                  overflow: "hidden",
                  backgroundColor: UI.surface,
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.1)",
                }}
              >
                {LEAGUE_SECTIONS.map((section) => {
                  const active = section.category === shownCategory;
                  const count = counts[section.category];
                  return (
                    <Pressable
                      key={section.category}
                      // On touch, not on release: the list switches at once,
                      // and a finger that slides a little can't cancel it.
                      onPressIn={() => setCategory(section.category)}
                      accessibilityRole="tab"
                      accessibilityState={{ selected: active }}
                      accessibilityLabel={`${section.title}, ${count} ${count === 1 ? "league" : "leagues"}`}
                      style={({ pressed }) => ({
                        // Shares the width by label length, so all three fit.
                        flexGrow: 1,
                        flexShrink: 1,
                        height: 46,
                        paddingHorizontal: 6,
                        alignItems: "center",
                        justifyContent: "center",
                        backgroundColor: active
                          ? THEME.accentSoft
                          : pressed
                            ? "rgba(255, 255, 255, 0.06)"
                            : "transparent",
                      })}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, maxWidth: "100%" }}>
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                          style={{
                            flexShrink: 1,
                            color: active ? UI.ink : UI.soft,
                            fontSize: 14,
                            fontWeight: active ? "800" : "600",
                          }}
                        >
                          {section.title}
                        </Text>
                        <View
                          style={{
                            minWidth: 18,
                            height: 18,
                            paddingHorizontal: 5,
                            borderRadius: 9,
                            alignItems: "center",
                            justifyContent: "center",
                            backgroundColor: active ? THEME.accent : "rgba(255, 255, 255, 0.1)",
                            borderWidth: 1,
                            borderColor: active ? THEME.accent : "rgba(255, 255, 255, 0.12)",
                          }}
                        >
                          <Text
                            style={{
                              color: active ? THEME.onAccent : UI.soft,
                              fontSize: 10.5,
                              fontWeight: "700",
                              fontVariant: ["tabular-nums"],
                            }}
                          >
                            {count}
                          </Text>
                        </View>
                      </View>
                      <View
                        style={{
                          position: "absolute",
                          left: 0,
                          right: 0,
                          bottom: 0,
                          height: 3,
                          backgroundColor: active ? THEME.accent : "transparent",
                        }}
                      />
                    </Pressable>
                  );
                })}
              </View>
              <Text style={{ color: UI.muted, fontSize: 12, lineHeight: 17, marginTop: 10, marginBottom: 10 }}>
                {shownLeagues.length > 1
                  ? `${activeSection.hint}. Hold and drag to put favourites first.`
                  : activeSection.hint}
              </Text>
            </>
          )}
        </View>
      )}
      {/* A league open: its back link and name stay fixed at the top while
          the tabs, your stats, standings and matches scroll under them. */}
      {selectedLeague && detailsReady && (
        // A hairline under the name, so the table scrolling up meets a clean
        // edge instead of running into the title.
        <View
          style={{
            paddingHorizontal: 16,
            paddingTop: 14,
            marginBottom: 10,
            borderBottomWidth: 1,
            borderBottomColor: UI.line,
          }}
        >
          <LeagueDetailsHeader
            name={standings?.league?.name ?? selectedLeague.name}
            onBack={closeDetails}
          />
        </View>
      )}
      <ScrollView
        ref={scrollViewRef}
        style={{ flex: 1 }}
        scrollEnabled={!dragging}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 2, paddingBottom: 80 }}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          onRefresh ? (
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[THEME.accent]}
              tintColor={THEME.accent}
              progressBackgroundColor={THEME.surfaceRaised}
            />
          ) : undefined
        }
      >
        {!detailsReady && (
          <>
            {actionModal === "join" && (
              <View style={{ marginTop: 12, marginBottom: 18, padding: 16, borderRadius: 12, backgroundColor: UI.surface }}>
                <Field
                  label="League code"
                  hint="Ask the league's admin for its invite code."
                  value={code}
                  onChangeText={setCode}
                  placeholder="e.g. abc123"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="go"
                  onSubmitEditing={() => !loading && code.trim() && onJoin(code.trim())}
                />
                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button label="Cancel" onPress={closeForm} />
                  <Button primary label="Join" disabled={loading || !code.trim()} onPress={() => onJoin(code.trim())} />
                </View>
              </View>
            )}

            {actionModal === "create" && (
              <View style={{ marginTop: 12, marginBottom: 18, padding: 16, borderRadius: 12, backgroundColor: UI.surface }}>
                <Field label="League name" value={name} onChangeText={setName} placeholder="Up to 30 characters" maxLength={30} />

                {/* FPL makes every league a manager creates private; public
                    leagues are FPL's own, filled with random teams. */}
                <Text style={{ color: UI.soft, fontSize: 12.5, fontWeight: "600", marginBottom: 6 }}>Privacy</Text>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    height: 44,
                    paddingHorizontal: 12,
                    borderRadius: 10,
                    backgroundColor: "rgba(255, 255, 255, 0.04)",
                    borderWidth: 1,
                    borderColor: "rgba(255, 255, 255, 0.12)",
                    marginBottom: 6,
                  }}
                >
                  <AppSymbol name={{ ios: "lock.fill", android: "lock", web: "lock" }} color={UI.soft} size={16} />
                  <Text style={{ color: UI.ink, fontSize: 14 }}>Private · invite code only</Text>
                </View>
                <Text style={{ color: UI.muted, fontSize: 11.5, lineHeight: 16, marginBottom: 14 }}>
                  FPL only lets managers create private leagues. Public leagues are run by FPL and filled with random teams.
                </Text>

                <Text style={{ color: UI.soft, fontSize: 12.5, fontWeight: "600", marginBottom: 6 }}>Type</Text>
                <View style={{ flexDirection: "row", gap: 8, marginBottom: 6 }}>
                  <Button label="Classic" active={leagueType === "classic"} onPress={() => setLeagueType("classic")} />
                  <Button label="Head-to-Head" active={leagueType === "h2h"} onPress={() => setLeagueType("h2h")} />
                </View>
                <Text style={{ color: UI.muted, fontSize: 11.5, lineHeight: 16, marginBottom: 14 }}>
                  {leagueType === "classic"
                    ? "Teams are ranked by total points. A cup starts in the second half of the season."
                    : "Teams play one match a week; the higher score wins. Knockout rounds end the season."}
                </Text>

                <Picker
                  label="Scoring starts"
                  value={`Gameweek ${scoringStartGw}`}
                  open={showGwDropdown}
                  onToggle={() => setShowGwDropdown((visible) => !visible)}
                  options={seasonGameweeks.map((gw) => ({ value: gw.id, label: `Gameweek ${gw.id}` }))}
                  onSelect={(gw) => {
                    setScoringStartGw(gw);
                    setShowGwDropdown(false);
                  }}
                />

                <Field
                  label="Maximum teams"
                  hint="Leave empty for no limit."
                  value={maxPlayers}
                  onChangeText={(text) => setMaxPlayers(text.replace(/[^0-9]/g, ""))}
                  placeholder="No limit"
                  keyboardType="number-pad"
                />

                {leagueType === "h2h" && (
                  <Picker
                    label="Knockout rounds"
                    value={knockout.label}
                    open={showKnockoutDropdown}
                    onToggle={() => setShowKnockoutDropdown((visible) => !visible)}
                    options={KNOCKOUT_OPTIONS.map((option) => ({
                      value: option.rounds,
                      label: option.label,
                      detail: option.detail,
                    }))}
                    onSelect={(rounds) => {
                      setKnockoutRounds(rounds);
                      setShowKnockoutDropdown(false);
                    }}
                    hint={knockout.detail}
                  />
                )}

                <View style={{ flexDirection: "row", gap: 8 }}>
                  <Button label="Cancel" onPress={closeForm} />
                  <Button
                    primary
                    label="Create league"
                    disabled={loading || !name.trim()}
                    onPress={() =>
                      onCreate(
                        name.trim(),
                        leagueType,
                        scoringStartGw,
                        leagueType === "h2h" ? knockoutRounds : undefined,
                        Number(maxPlayers) >= 2 ? Number(maxPlayers) : undefined,
                      )
                    }
                  />
                </View>
              </View>
            )}

            {!!error && (
              <Text style={{ color: UI.bad, fontSize: 13, lineHeight: 18, marginTop: 12 }}>{error}</Text>
            )}

            {leagues.length === 0 ? (
              <Text style={{ color: UI.muted, marginTop: 24, fontSize: 13, textAlign: "center" }}>
                {"You aren't in any leagues yet."}
              </Text>
            ) : (
              <>
                {shownLeagues.length === 0 && (
                  <Text style={{ color: UI.muted, marginTop: 14, fontSize: 13, textAlign: "center" }}>
                    {`You aren't in any ${activeSection.title.toLowerCase()} leagues yet.`}
                  </Text>
                )}
                {/* Every type's list stays built, and the tabs only show one
                    or another: switching is instant, instead of rebuilding
                    the list (and each row's drag gesture) on every tap,
                    which on slower phones left the tap looking ignored. */}
                {LEAGUE_SECTIONS.map(({ category: kind }) => {
                  const list = leaguesIn(kind);
                  if (list.length === 0) return null;
                  return (
                    <View key={kind} style={{ display: kind === shownCategory ? "flex" : "none" }}>
                      <Group>
                        <DraggableList
                          items={list}
                          keyOf={orderKey}
                          onMove={moveIn(kind)}
                          onDragChange={onDragChange}
                          liftedBackground={THEME.surfaceRaised}
                          renderItem={(league, index) => (
                            <LeagueCard
                              league={league}
                              first={index === 0}
                              loading={openingLeague?.id === league.id && openingLeague.kind === league.kind}
                              onPress={tapLeague}
                            />
                          )}
                        />
                      </Group>
                    </View>
                  );
                })}
              </>
            )}
            {/* General: the FPL Cup, the game-wide knockout, under the leagues. */}
            {shownCategory === "general" && !!userEntryId && (
              <FplCupCard entry={userEntryId} refreshSignal={refreshSignal} onViewMember={onViewMember} />
            )}
          </>
        )}

        {selectedLeague && detailsReady && (
          <FadeIn key={`${selectedLeague.kind}-${selectedLeague.id}`} offsetX={24} offsetY={0}>
            <LeagueDetails
              // Remount per league so the Standings/Matches tab starts fresh.
              key={`${selectedLeague.kind}-${selectedLeague.id}`}
              league={selectedLeague}
              standings={standings}
              userStanding={userStanding}
              userEntryId={userEntryId}
              userTotalPoints={userTotalPoints}
              liveEventId={liveEventId}
              liveEventPoints={liveEventPoints}
              h2hMatches={h2hMatches}
              h2hEvent={h2hEvent}
              h2hLoading={h2hLoading}
              gameweeks={gameweeks}
              loading={loading}
              error={error}
              inviteCode={inviteCode}
              onBack={closeDetails}
              onPage={(page) => onSelectLeague(selectedLeague, page)}
              onGetInviteCode={() => onGetInviteCode(selectedLeague)}
              onSelectH2hEvent={(event) => onSelectH2hEvent(selectedLeague, event)}
              onViewMember={onViewMember}
              refreshSignal={refreshSignal}
            />
          </FadeIn>
        )}
      </ScrollView>
    </View>
  );
}
