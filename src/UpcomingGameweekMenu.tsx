// Home: a dropdown of the gameweeks still to come, opened from the GW pill
// above the pitch. Picking one shows that gameweek's opponents and
// difficulty on the player cards (the lineup itself is still the one for
// the next deadline).
import { useEffect, useRef } from "react";
import { FlatList, Modal, Pressable, Text } from "react-native";
import type { Gameweek } from "./fpl";
import { THEME } from "./theme";

const ROW_HEIGHT = 42;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const shortDate = (iso?: string | null) => {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return `${DAYS[date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]}`;
};

type Props = {
  visible: boolean;
  // Where the panel opens: under the pill that opened it (window position).
  anchor: { x: number; y: number } | null;
  // The upcoming gameweeks, soonest first; the first is the one being picked.
  gameweeks: Gameweek[];
  selected: number;
  onSelect: (gameweek: number) => void;
  onClose: () => void;
};

export function UpcomingGameweekMenu({ visible, anchor, gameweeks, selected, onSelect, onClose }: Props) {
  const list = useRef<FlatList<Gameweek>>(null);
  const selectedIndex = Math.max(0, gameweeks.findIndex((gw) => gw.id === selected));
  // Open with the chosen gameweek in view.
  useEffect(() => {
    if (!visible || selectedIndex < 3) return;
    const timer = setTimeout(() => list.current?.scrollToIndex({ index: selectedIndex, viewPosition: 0.5, animated: false }), 0);
    return () => clearTimeout(timer);
  }, [visible, selectedIndex]);

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={onClose}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Close gameweek list"
        onPress={onClose}
        style={{ flex: 1, backgroundColor: "rgba(3, 5, 12, 0.45)" }}
      >
        <Pressable
          // Taps inside the panel don't close it.
          onPress={() => {}}
          style={{
            position: "absolute",
            top: (anchor?.y ?? 160) + 4,
            left: Math.max(8, anchor?.x ?? 12),
            width: 190,
            maxHeight: ROW_HEIGHT * 7 + 8,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: "rgba(255, 255, 255, 0.08)",
            backgroundColor: THEME.surfaceRaised,
            overflow: "hidden",
            elevation: 14,
            shadowColor: "#000",
            shadowOpacity: 0.4,
            shadowRadius: 16,
            shadowOffset: { width: 0, height: 8 },
          }}
        >
          <FlatList
            ref={list}
            data={gameweeks}
            keyExtractor={(gw) => String(gw.id)}
            getItemLayout={(_, index) => ({ length: ROW_HEIGHT, offset: ROW_HEIGHT * index + 4, index })}
            contentContainerStyle={{ paddingVertical: 4 }}
            showsVerticalScrollIndicator={false}
            renderItem={({ item, index }) => {
              const on = item.id === selected;
              return (
                <Pressable
                  onPress={() => onSelect(item.id)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  accessibilityLabel={`Gameweek ${item.id}${index === 0 ? ", next deadline" : ""}`}
                  style={({ pressed }) => ({
                    height: ROW_HEIGHT,
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 8,
                    marginHorizontal: 4,
                    paddingHorizontal: 10,
                    borderRadius: 10,
                    backgroundColor: on
                      ? "rgba(0, 217, 130, 0.14)"
                      : pressed
                        ? "rgba(255, 255, 255, 0.06)"
                        : "transparent",
                  })}
                >
                  <Text style={{ color: on ? THEME.accent : THEME.ink, fontSize: 13.5, fontWeight: "800", width: 48 }}>
                    GW {item.id}
                  </Text>
                  <Text numberOfLines={1} style={{ flex: 1, color: THEME.muted, fontSize: 11.5, fontWeight: "600" }}>
                    {index === 0 ? "Next" : shortDate(item.deadlineTime)}
                  </Text>
                </Pressable>
              );
            }}
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
