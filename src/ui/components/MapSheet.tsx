import { Text, useTheme } from "@obop/ui-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Animated, PanResponder, Pressable, ScrollView, View } from "react-native";
import { t } from "../../i18n/index.ts";
import { useReduceMotion } from "../hooks/motion.ts";
import { GROUP_INSET, GROUP_RADIUS, SHADOW } from "../look.ts";
import { dragHeight, settle, settleMs, toggled, type SheetState } from "../view/map-sheet.ts";
import type { TripLine } from "../view/trips-list.ts";
import { RecentTrips } from "./RecentTrips.tsx";

/** The height of the folded sheet: its handle and the row of today's and this month's km. */
export const SHEET_FOLDED = 92;

/** The handle at the top of the sheet. */
const HANDLE = { width: 36, height: 5 };

/**
 * The sheet over the bottom of the map (G2, docs/spec.md 15.4), above the switcher: folded, the km
 * of today and of this month; pulled up by its handle (or tapped), the trips of today and
 * yesterday, with the way to History. It settles as `view/map-sheet.ts` says, at once when the
 * phone asks for less motion. To a screen reader its top is a button that opens and folds it. It
 * folds by itself when something is picked on the map (`folded`), whose card it would cover (issue
 * #13); pulled up again, it stays open.
 */
export function MapSheet({
  today,
  month,
  lines,
  onOpen,
  onHistory,
  bottom,
  openHeight,
  folded = false,
}: {
  /** The km of today and of this month, as the screen shows them. */
  today: string;
  month: string;
  /** The trips of today and yesterday, newest first. */
  lines: readonly TripLine[];
  onOpen: (tripId: string) => void;
  onHistory: () => void;
  /** Its distance from the bottom of the screen: above the switcher. */
  bottom: number;
  /** Its height when open. */
  openHeight: number;
  /** Folds it when it turns true: something picked on the map, whose card is under it. */
  folded?: boolean;
}) {
  const theme = useTheme();
  const reduceMotion = useReduceMotion();
  const open = Math.max(SHEET_FOLDED, openHeight);
  const height = useRef(new Animated.Value(SHEET_FOLDED)).current;
  const [state, setState] = useState<SheetState>("folded");
  // The state and the height at the start of a drag, for the handlers made once.
  const stateNow = useRef<SheetState>("folded");
  const startHeight = useRef(SHEET_FOLDED);

  const goTo = useMemo(
    () => (next: SheetState) => {
      stateNow.current = next;
      setState(next);
      Animated.timing(height, {
        toValue: next === "open" ? open : SHEET_FOLDED,
        duration: settleMs(reduceMotion),
        useNativeDriver: false,
      }).start();
    },
    [height, open, reduceMotion],
  );

  // Something picked on the map: an open sheet folds, so its card shows (issue #13).
  useEffect(() => {
    if (folded && stateNow.current === "open") goTo("folded");
  }, [folded, goTo]);

  // A new size of the screen (turned, the switcher grown): an open sheet takes the new height.
  useEffect(() => {
    if (stateNow.current === "open") height.setValue(open);
  }, [height, open]);

  const pan = useMemo(
    () =>
      PanResponder.create({
        // In the capture phase: a vertical move takes the touch from the handle's Pressable (which
        // keeps a tap), so the sheet follows the finger.
        onMoveShouldSetPanResponderCapture: (_, g) =>
          Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          height.stopAnimation((value) => {
            startHeight.current = value;
          });
        },
        onPanResponderMove: (_, g) => {
          height.setValue(dragHeight(startHeight.current, g.dy, SHEET_FOLDED, open));
        },
        onPanResponderRelease: (_, g) =>
          goTo(settle(stateNow.current, g.dy, g.vy, open - SHEET_FOLDED)),
        onPanResponderTerminate: (_, g) =>
          goTo(settle(stateNow.current, g.dy, g.vy, open - SHEET_FOLDED)),
      }),
    [height, open, goTo],
  );

  const isOpen = state === "open";
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: theme.space[3],
        right: theme.space[3],
        bottom,
        height,
        borderRadius: GROUP_RADIUS,
        backgroundColor: theme.c.surface,
        borderWidth: 1,
        borderColor: theme.c.border,
        overflow: "hidden",
        elevation: 8,
        shadowColor: SHADOW,
        shadowOpacity: 0.2,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 2 },
      }}
      testID="map-sheet"
    >
      <View {...pan.panHandlers}>
        <Pressable
          onPress={() => goTo(toggled(stateNow.current))}
          accessibilityRole="button"
          accessibilityState={{ expanded: isOpen }}
          accessibilityHint={t(isOpen ? "map.sheet.fold" : "map.sheet.open")}
          testID="map-sheet-handle"
          style={{ height: SHEET_FOLDED, paddingHorizontal: GROUP_INSET }}
        >
          <View style={{ alignItems: "center", paddingTop: theme.space[2] }}>
            <View
              style={{
                ...HANDLE,
                borderRadius: HANDLE.height / 2,
                backgroundColor: theme.c.borderStrong,
              }}
            />
          </View>
          <View
            style={{ flexDirection: "row", gap: 24, paddingTop: theme.space[2] }}
            testID="statistics"
          >
            <View style={{ flex: 1 }}>
              <Text tone="muted">{t("home.today")}</Text>
              <Text variant="title" testID="today-km">
                {today}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text tone="muted">{t("home.month")}</Text>
              <Text variant="title" testID="month-km">
                {month}
              </Text>
            </View>
          </View>
        </Pressable>
      </View>
      {/* Drawn only while open, so a folded sheet keeps nothing under it for a screen reader. */}
      {isOpen ? (
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{
            paddingHorizontal: theme.space[3],
            paddingBottom: theme.space[3],
          }}
        >
          <RecentTrips lines={lines} onOpen={onOpen} onHistory={onHistory} />
        </ScrollView>
      ) : null}
    </Animated.View>
  );
}
