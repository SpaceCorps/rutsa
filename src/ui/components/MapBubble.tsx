import { Text, useTheme } from "@obop/ui-native";
import { View } from "react-native";
import { MAP_PLACE, MAP_RING, SHADOW } from "../look.ts";

/** The width of the pin, in dp: its round head; its point lies under the head's middle. */
const PIN = 28;

/** The dark ring round the pin and the dark dot in its head, in dp. */
const PIN_RING = 3;
const PIN_DOT = 9;

/**
 * The height of the pin from the top of its head to its point: the head is a square with three
 * corners rounded to a circle, turned by 45 degrees so its fourth corner points down.
 */
const PIN_HEIGHT = Math.ceil(PIN / 2 + (PIN * Math.SQRT2) / 2);

/**
 * The pin: a drop in the purple of the app with a dark ring and a dark dot in its head (M3b), as maps
 * mark a place, its point on the place. It does not fall onto the map: on Android MapLibre draws what
 * stands at a place once and moves it no more, so an animation inside it never plays.
 */
function Pin() {
  return (
    <View style={{ width: PIN, height: PIN_HEIGHT }} testID="pin-head">
      <View
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: PIN,
          height: PIN,
          borderRadius: PIN / 2,
          borderBottomRightRadius: 0,
          backgroundColor: MAP_PLACE,
          borderWidth: PIN_RING,
          borderColor: MAP_RING,
          alignItems: "center",
          justifyContent: "center",
          transform: [{ rotate: "45deg" }],
          elevation: 4,
          shadowColor: SHADOW,
          shadowOpacity: 0.35,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 2 },
        }}
      >
        <View
          style={{
            width: PIN_DOT,
            height: PIN_DOT,
            borderRadius: PIN_DOT / 2,
            backgroundColor: MAP_RING,
          }}
        />
      </View>
    </View>
  );
}

/**
 * What stands over a place of the map (G4): words in a bubble (the name of a saved place, or which
 * end of a route and when) and under it a pin whose point is the place; a dropped pin alone has no
 * bubble. Drawn by the map at the place (`RutsaMap`'s `annotation`); a tap
 * on the map elsewhere closes it. It holds no buttons: on Android MapLibre keeps the taps of what it
 * draws at a place, so the screens put the buttons in a card (`PickedCard`).
 */
export function MapBubble({
  title,
  pin = true,
  testID,
}: {
  title?: string;
  /** A pin under the bubble: a long press and a saved place have one, a route's end has its dot. */
  pin?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View style={{ alignItems: "center" }} testID={testID}>
      {title === undefined ? null : (
        <View
          style={{
            paddingHorizontal: theme.space[3],
            paddingVertical: theme.space[2],
            borderRadius: 16,
            backgroundColor: theme.c.surface,
            borderWidth: 1,
            borderColor: theme.c.border,
            elevation: 6,
            shadowColor: SHADOW,
            shadowOpacity: 0.25,
            shadowRadius: 8,
            shadowOffset: { width: 0, height: 2 },
          }}
        >
          <Text variant="body" testID={testID === undefined ? undefined : `${testID}-title`}>
            {title}
          </Text>
        </View>
      )}
      {pin ? (
        // A pin alone has its point on the place; under words, a little room between them.
        <View style={{ marginTop: title === undefined ? 0 : 4 }}>
          <Pin />
        </View>
      ) : (
        // The point of the bubble, over the route's end dot.
        <View style={{ height: 14 }} />
      )}
    </View>
  );
}
