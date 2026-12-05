import { Pressable, View } from "react-native";
import { t } from "../../i18n/index.ts";
import { GROUP_RADIUS } from "../look.ts";
import { tripView } from "../view/map-camera.ts";
import { pauseLinks, routeEnds, routeLines, type RoutePoint } from "../view/map-route.ts";
import { RutsaMap } from "./map/RutsaMap.tsx";

/** The height of the card, in dp: the route readable, the details of the trip still under it. */
export const ROUTE_CARD_HEIGHT = 200;

/**
 * The route of a trip on its screen (G3, docs/spec.md 15.4): the map fitted to its positions, its
 * segments in red, its pauses thin and dashed, its start green and its end red. A picture, not a
 * map to move: the screen scrolls, and a map that took the finger would fight it. A tap opens the
 * route over the whole screen (`onOpen`), where it moves; a clear layer over the map takes the tap,
 * so the map never sees it.
 */
export function RouteCard({
  points,
  onOpen,
}: {
  /** The stored positions of the trip; the card is shown only with one at least (`showsRoute`). */
  points: readonly RoutePoint[];
  onOpen: () => void;
}) {
  const opening = tripView(points);
  if (opening === null) return null;
  return (
    <View
      style={{ height: ROUTE_CARD_HEIGHT, borderRadius: GROUP_RADIUS, overflow: "hidden" }}
      testID="trip-route"
    >
      <RutsaMap
        style={{ flex: 1 }}
        opening={opening}
        route={routeLines(points)}
        ends={routeEnds(points)}
        pauses={pauseLinks(points)}
        interactive={false}
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("trip.route.card")}
        accessibilityHint={t("trip.route.hint")}
        onPress={onOpen}
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        testID="trip-route-open"
      />
    </View>
  );
}
