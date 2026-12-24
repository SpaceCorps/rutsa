import { Text, useTheme } from "@obop/ui-native";
import { useEffect, useRef } from "react";
import { Animated, View } from "react-native";
import { MAP_PLACE, MAP_RING, SHADOW } from "../look.ts";

/** The width of the pin, in dp: its round head; its point lies under the head's middle. */
export const PIN = 28;

/** The dark ring round the pin and the dark dot in its head, in dp. */
const PIN_RING = 3;
const PIN_DOT = 9;

/**
 * The height of the pin from the top of its head to its point: the head is a square with three
 * corners rounded to a circle, turned by 45 degrees so its fourth corner points down.
 */
export const PIN_HEIGHT = Math.ceil(PIN / 2 + (PIN * Math.SQRT2) / 2);

/** How far a dropped pin falls onto the map, in dp. */
const DROP = 24;

/**
 * The pin: a drop in the purple of the app with a dark ring and a dark dot in its head (M3b), as maps
 * mark a place, its point on the place. `drop`: it falls onto the map and settles with a small
 * bounce, as a pin a long press drops; only over the map (`MapCallout`), since on Android MapLibre
 * draws what stands at a place once, and an animation inside it never plays.
 */
export function Pin({ drop = false }: { drop?: boolean }) {
  const fall = useRef(new Animated.Value(drop ? -DROP : 0)).current;
  useEffect(() => {
    if (!drop) return;
    Animated.spring(fall, { toValue: 0, useNativeDriver: true, speed: 14, bounciness: 10 }).start();
  }, [drop, fall]);
  return (
    <Animated.View
      style={{ width: PIN, height: PIN_HEIGHT, transform: [{ translateY: fall }] }}
      testID="pin-head"
    >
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
    </Animated.View>
  );
}

/**
 * Words over a place of the map, drawn by the map at the place (`RutsaMap`'s `annotation`): which
 * end of a route and when (G4), over the end's dot, or over a pin. It holds no buttons: on Android
 * MapLibre keeps the taps of what it draws at a place. A place picked on the home map, with its
 * buttons, is a view over the map instead (`MapCallout`, M3b).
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
