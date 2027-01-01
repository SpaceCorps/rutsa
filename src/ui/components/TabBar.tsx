import { useTheme } from "@obop/ui-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { t, type MessageKey } from "../../i18n/index.ts";
import { GLASS_SELECTED, SHADOW, TAB_BAR_LINE } from "../look.ts";
import { Glass, LIQUID_GLASS } from "./Glass.tsx";
import { Icon, type IconName } from "./icons.tsx";
import { Fade } from "./Screen.tsx";
import { TABS, type Tab } from "../view/router.ts";

/** The height of the row of tabs, with the padding of the switcher round it. */
const BAR = 56;
/** Its distance from the bottom of the screen (above the bar of the system). */
const LIFT = 14;
/** The padding of the switcher round its tabs. */
const PAD = 4;
/** The width of a tab. */
const TAB_WIDTH = 92;
/** The size of the symbol of a tab, the same for all three: the tabs have no words (M3a). */
const TAB_ICON = 26;
/**
 * The width of the switcher: its tabs, its padding and its line. The search bar of the map is as
 * wide (M3a).
 */
export const TAB_BAR_WIDTH = TABS.length * TAB_WIDTH + 2 * PAD + 2;
const WIDTH = TAB_BAR_WIDTH;
/** The thickness of its line (`TAB_BAR_LINE`); none on Liquid Glass, which has an edge of its own. */
const LINE = LIQUID_GLASS ? 0 : TAB_BAR_LINE;
/**
 * The distance of the words of the record widget from the top edge of the switcher (with its line):
 * that of the words of the card of a trip from its top (`CurrentWidget`).
 */
export const WIDGET_TOP = 16;

/**
 * The room the tabs leave at their bottom for the switcher before it has been measured: its row of
 * tabs, its distance from the bottom and a gap above it. Once measured, `onRoom` says the room.
 */
export const TAB_BAR_ROOM = BAR + LIFT + 4;

const TAB_LOOK: Readonly<Record<Tab, { icon: IconName; label: MessageKey }>> = {
  profile: { icon: "person", label: "tabs.profile" },
  history: { icon: "list", label: "tabs.history" },
  map: { icon: "map", label: "tabs.map" },
};

/**
 * The switcher at the bottom of the tabs, as in Telegram: a round-ended panel that lies over the
 * screen, with the record widget (`header`) over History, Map (the home screen) and Profile, each
 * a symbol without words (M3a; a screen reader still says its name); the tab shown is marked, white
 * on a place of the screen's colour, the others grey. It is at the bottom of every screen, the
 * footer of the app: on a screen over the tabs no tab is marked. On iOS 26 it is Liquid Glass
 * (`Glass`, M3c), the tab shown a light pill in it, and the screen shows through it.
 */
export function TabBar({
  tab,
  onTab,
  bottom,
  header,
  onRoom,
  fade = true,
}: {
  /** The tab shown, marked; `null` on a screen over the tabs (a trip, Manual add), none marked. */
  tab: Tab | null;
  onTab: (tab: Tab) => void;
  /** The space of the bar of the system under it. */
  bottom: number;
  /** Drawn over the tabs, in the switcher: the record widget. */
  header: ReactNode;
  /** The room the tabs keep at their bottom for it, said each time its height changes. */
  onRoom?: (room: number) => void;
  /**
   * The ground that fades over content scrolling under it; off over the map (M3a), where nothing
   * scrolls under it and its bands would show over the streets.
   */
  fade?: boolean;
}) {
  const theme = useTheme();
  const tabs = (
    <View style={{ height: BAR - 2 * PAD, flexDirection: "row", justifyContent: "center" }}>
      {TABS.map((name) => {
        const shown = name === tab;
        const look = TAB_LOOK[name];
        // The tab shown is white on a place of the screen's colour (a light pill on the glass); the
        // others are grey.
        const ink = shown ? theme.c.text : theme.c.textSubtle;
        const place = LIQUID_GLASS ? GLASS_SELECTED : theme.c.bg;
        return (
          <Pressable
            key={name}
            accessibilityRole="tab"
            accessibilityState={{ selected: shown }}
            accessibilityLabel={t(look.label)}
            onPress={() => onTab(name)}
            testID={`tab-${name}`}
            style={{
              width: TAB_WIDTH,
              borderRadius: (BAR - 2 * PAD) / 2,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: shown ? place : "transparent",
            }}
          >
            <Icon name={look.icon} color={ink} size={TAB_ICON} />
          </Pressable>
        );
      })}
    </View>
  );
  return (
    // From the bottom of the screen to a little above the switcher: a ground of the screen's colour,
    // whole at the bottom and fading to nothing at its top, over the content that scrolls under it.
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingTop: theme.space[4],
        paddingBottom: bottom + LIFT,
        alignItems: "center",
      }}
    >
      {/* On Liquid Glass the content under it shows through the glass, blurred, as in iOS 26. */}
      {fade && !LIQUID_GLASS ? <Fade color={theme.c.bg} toward="top" /> : null}
      <Glass
        accessibilityRole="tablist"
        testID="tab-bar"
        onLayout={(e) => onRoom?.(e.nativeEvent.layout.height + LIFT + 4)}
        fill={theme.c.surface}
        line={theme.c.border}
        lineWidth={LINE}
        shadow={{
          elevation: 8,
          shadowColor: SHADOW,
          shadowOpacity: 0.15,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
        }}
        style={{ width: WIDTH, padding: PAD, borderRadius: 28 }}
      >
        {/* The record widget over the tabs, as wide as the switcher (its padding taken back): its
          words as far from the left and the top edge as those of the card of a trip
          (`CurrentWidget`); the round button as far from the right edge as from the tabs (in
          `RecordPanel`). */}
        <View
          style={{
            marginHorizontal: -PAD,
            marginTop: -PAD,
            paddingTop: WIDGET_TOP - LINE,
            paddingBottom: theme.space[3] + 3,
          }}
        >
          {header}
        </View>
        {tabs}
      </Glass>
    </View>
  );
}
