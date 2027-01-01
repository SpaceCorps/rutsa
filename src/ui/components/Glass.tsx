import { useTheme } from "@obop/ui-native";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";
import type { ReactNode } from "react";
import { Platform, View, type StyleProp, type ViewProps, type ViewStyle } from "react-native";

/**
 * Whether the phone draws Liquid Glass: iOS 26 and later (`expo-glass-effect`). Android and an
 * older iOS keep the plain surfaces. Read once: it does not change while the app runs. The system
 * applies the driver's own settings to the glass by itself (Clear or Tinted, Reduce Transparency).
 */
export const LIQUID_GLASS = Platform.OS === "ios" && isLiquidGlassAvailable();

/**
 * A surface that floats over the screen: Liquid Glass where the phone has it (M3c), the screen
 * underneath showing through, blurred; elsewhere the plain surface it replaces, with its fill, its
 * line and its shadow. The glass has an edge and a depth of its own, so it takes neither the line
 * nor the shadow. Its corners are those of `style` (`borderRadius`), as on a plain view.
 */
export function Glass({
  fill,
  line,
  lineWidth = 1,
  shadow,
  tint,
  interactive = false,
  style,
  children,
  ...rest
}: Omit<ViewProps, "style"> & {
  /** The colour of the plain surface. */
  fill: string;
  /** The colour of its line, if it has one. */
  line?: string;
  lineWidth?: number;
  /** Its shadow, if it has one. */
  shadow?: ViewStyle;
  /** A colour the glass is tinted with (a main button), if any. */
  tint?: string;
  /** Whether the glass answers a touch with the light of the system (a button). */
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
}) {
  const theme = useTheme();
  if (!LIQUID_GLASS) {
    return (
      <View
        {...rest}
        style={[
          style,
          { backgroundColor: fill },
          line ? { borderWidth: lineWidth, borderColor: line } : null,
          shadow ?? null,
        ]}
      >
        {children}
      </View>
    );
  }
  return (
    <GlassView
      {...rest}
      glassEffectStyle="regular"
      colorScheme={theme.mode === "dark" ? "dark" : "light"}
      tintColor={tint}
      isInteractive={interactive}
      style={style}
    >
      {children}
    </GlassView>
  );
}
