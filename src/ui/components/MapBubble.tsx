import { Text, useTheme } from "@obop/ui-native";
import { View } from "react-native";
import { MAP_PLACE, ON_FILL, SHADOW } from "../look.ts";

/** The size of the pin under a bubble, in dp. */
const PIN = 18;

/**
 * What stands over a place of the map (G4): words in a bubble (the name of a saved place, or which
 * end of a route and when) and under it a pin whose point is the place; a dropped pin alone has no
 * bubble. Drawn by the map at the place (`RutsaMap`'s `annotation`); a tap on the map elsewhere
 * closes it. It holds no buttons: on Android MapLibre keeps the taps of what it draws at a place,
 * so the screens put the buttons in a card (`PickedCard`).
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
        <View style={{ alignItems: "center", marginTop: 4 }}>
          <View
            style={{
              width: PIN,
              height: PIN,
              borderRadius: PIN / 2,
              backgroundColor: MAP_PLACE,
              borderWidth: 3,
              borderColor: ON_FILL,
            }}
          />
          <View style={{ width: 3, height: 8, backgroundColor: ON_FILL, borderRadius: 1.5 }} />
        </View>
      ) : (
        // The point of the bubble, over the route's end dot.
        <View style={{ height: 14 }} />
      )}
    </View>
  );
}
