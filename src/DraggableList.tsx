// A list whose rows are moved by holding one and dragging it up or down.
// The row follows the finger; the others slide aside to show where it will
// land. Gesture callbacks run on the JS thread (the lists are short); only
// the movement itself is animated on the UI thread.
import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { SharedValue } from "react-native-reanimated";

const HOLD_MS = 300;
const SLIDE_MS = 160;

type Props<T> = {
  items: T[];
  keyOf: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  // A row was dropped somewhere else: move it from one index to the other.
  onMove: (from: number, to: number) => void;
  // A drag started or ended (stop the page scrolling meanwhile).
  onDragChange?: (dragging: boolean) => void;
  // Behind the lifted row, so it doesn't show the rows under it.
  liftedBackground: string;
};

export function DraggableList<T>({ items, keyOf, renderItem, onMove, onDragChange, liftedBackground }: Props<T>) {
  const heights = useRef(new Map<string, number>());
  const active = useSharedValue(-1);
  const hover = useSharedValue(-1);
  const dragY = useSharedValue(0);
  const activeHeight = useSharedValue(0);
  // While a drop is being committed, rows snap rather than slide.
  const animate = useSharedValue(true);
  const pendingReset = useRef(false);

  const heightAt = (index: number) => heights.current.get(keyOf(items[index])) ?? 0;

  // The new order is on screen: put every row back to rest.
  useLayoutEffect(() => {
    if (!pendingReset.current) return;
    pendingReset.current = false;
    active.set(-1);
    hover.set(-1);
    dragY.set(0);
  }, [items, active, hover, dragY]);

  const start = (index: number) => {
    animate.set(true);
    activeHeight.set(heightAt(index));
    dragY.set(0);
    hover.set(index);
    active.set(index);
    onDragChange?.(true);
  };

  const drag = (index: number, translationY: number) => {
    let top = 0;
    for (let i = 0; i < index; i++) top += heightAt(i);
    let total = 0;
    for (let i = 0; i < items.length; i++) total += heightAt(i);
    const own = heightAt(index);
    // Keep the row within the list.
    const y = Math.max(-top, Math.min(total - top - own, translationY));
    dragY.set(y);
    // The slot under the row's centre.
    const centre = top + y + own / 2;
    let acc = 0;
    let slot = items.length - 1;
    for (let i = 0; i < items.length; i++) {
      acc += heightAt(i);
      if (centre < acc) {
        slot = i;
        break;
      }
    }
    hover.set(slot);
  };

  const drop = (index: number) => {
    const to = hover.get();
    onDragChange?.(false);
    if (to < 0 || to === index) {
      animate.set(true);
      dragY.set(withTiming(0, { duration: SLIDE_MS }));
      active.set(-1);
      hover.set(-1);
      return;
    }
    // Hold everything where it is until the new order renders.
    animate.set(false);
    let offset = 0;
    if (to > index) for (let i = index + 1; i <= to; i++) offset += heightAt(i);
    else for (let i = to; i < index; i++) offset -= heightAt(i);
    dragY.set(offset);
    pendingReset.current = true;
    onMove(index, to);
  };

  return (
    <View>
      {items.map((item, index) => {
        const key = keyOf(item);
        return (
          <DragRow
            key={key}
            index={index}
            active={active}
            hover={hover}
            dragY={dragY}
            activeHeight={activeHeight}
            animate={animate}
            liftedBackground={liftedBackground}
            onLayoutHeight={(h) => heights.current.set(key, h)}
            onStart={start}
            onDrag={drag}
            onDrop={drop}
          >
            {renderItem(item, index)}
          </DragRow>
        );
      })}
    </View>
  );
}

function DragRow({
  index,
  active,
  hover,
  dragY,
  activeHeight,
  animate,
  liftedBackground,
  onLayoutHeight,
  onStart,
  onDrag,
  onDrop,
  children,
}: {
  index: number;
  active: SharedValue<number>;
  hover: SharedValue<number>;
  dragY: SharedValue<number>;
  activeHeight: SharedValue<number>;
  animate: SharedValue<boolean>;
  liftedBackground: string;
  onLayoutHeight: (height: number) => void;
  onStart: (index: number) => void;
  onDrag: (index: number, translationY: number) => void;
  onDrop: (index: number) => void;
  children: ReactNode;
}) {
  const dragging = useRef(false);
  const pan = usePanGesture({
    runOnJS: true,
    activateAfterLongPress: HOLD_MS,
    onActivate: () => {
      dragging.current = true;
      onStart(index);
    },
    onUpdate: (event) => {
      if (dragging.current) onDrag(index, event.translationY);
    },
    onFinalize: () => {
      if (!dragging.current) return;
      dragging.current = false;
      onDrop(index);
    },
  });

  const style = useAnimatedStyle(() => {
    const a = active.value;
    if (a === index) {
      return {
        zIndex: 10,
        elevation: 12,
        shadowOpacity: 0.45,
        backgroundColor: liftedBackground,
        transform: [{ translateY: dragY.value }, { scale: withTiming(1.02, { duration: 120 }) }],
      };
    }
    let shift = 0;
    if (a >= 0) {
      const h = hover.value;
      if (index > a && index <= h) shift = -activeHeight.value;
      else if (index < a && index >= h) shift = activeHeight.value;
    }
    return {
      zIndex: 0,
      elevation: 0,
      shadowOpacity: 0,
      backgroundColor: "transparent",
      transform: [
        { translateY: animate.value ? withTiming(shift, { duration: SLIDE_MS }) : shift },
        { scale: 1 },
      ],
    };
  });

  return (
    <GestureDetector gesture={pan}>
      <Animated.View
        onLayout={(event) => onLayoutHeight(event.nativeEvent.layout.height)}
        style={[{ borderRadius: 12, shadowColor: "#000", shadowRadius: 12, shadowOffset: { width: 0, height: 6 } }, style]}
      >
        {children}
      </Animated.View>
    </GestureDetector>
  );
}
