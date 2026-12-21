import { SymbolView } from "expo-symbols";
import type { SymbolViewProps } from "expo-symbols";
// Android draws symbols from a font: a heavier weight is its own font file,
// loaded only where a symbol asks for it.
import semiBold from "expo-symbols/androidWeights/semiBold";

export function AppSymbol({
  name,
  color,
  size = 20,
  heavy = false,
}: {
  name: SymbolViewProps["name"];
  color: string;
  size?: number;
  // A slightly thicker stroke than the default.
  heavy?: boolean;
}) {
  return (
    <SymbolView
      name={name}
      tintColor={color}
      size={size}
      weight={heavy ? { ios: "semibold", android: semiBold } : undefined}
      accessible={false}
      style={{ width: size, height: size }}
    />
  );
}
