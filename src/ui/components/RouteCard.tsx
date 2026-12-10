import { Text, useTheme } from "@obop/ui-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { t } from "../../i18n/index.ts";
import { GROUP_RADIUS } from "../look.ts";
import { tripView, type View as MapView } from "../view/map-camera.ts";
import { planFeatures, planView, type Plan } from "../view/map-plan.ts";
import { pauseLinks, routeEnds, routeLines, type RoutePoint } from "../view/map-route.ts";
import { RutsaMap } from "./map/RutsaMap.tsx";

/** The height of the card, in dp: the route readable, the details of the trip still under it. */
export const ROUTE_CARD_HEIGHT = 200;

/**
 * The frame of a map on a trip's screen and on Manual add: a picture, not a map to move, since the
 * screen scrolls and a map that took the finger would fight it. A clear layer over the map takes
 * the tap (`onOpen`), so the map never sees it; without `onOpen` (a trip being edited, issue #12)
 * nothing takes it, and the card is a picture only.
 */
function MapCard({
  label,
  hint,
  onOpen,
  testID,
  children,
}: {
  label: string;
  hint: string;
  onOpen?: () => void;
  testID: string;
  children: ReactNode;
}) {
  return (
    <View
      style={{ height: ROUTE_CARD_HEIGHT, borderRadius: GROUP_RADIUS, overflow: "hidden" }}
      testID={testID}
    >
      {children}
      {onOpen === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={hint}
          onPress={onOpen}
          style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
          testID={`${testID}-open`}
        />
      )}
    </View>
  );
}

/**
 * The route of a recorded trip on its screen (G3, docs/spec.md 15.4): the map fitted to its
 * positions, its segments in red, its pauses thin and dashed, its start green and its end red. A
 * tap opens the route over the whole screen (`onOpen`), where it moves.
 */
export function RouteCard({
  points,
  onOpen,
}: {
  /** The stored positions of the trip; the card is shown only with one at least (`showsRoute`). */
  points: readonly RoutePoint[];
  /** Left out while the trip is edited: the card is not opened then (issue #12). */
  onOpen?: () => void;
}) {
  const opening = tripView(points);
  if (opening === null) return null;
  return (
    <MapCard
      label={t("trip.route.card")}
      hint={t("trip.route.hint")}
      onOpen={onOpen}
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
    </MapCard>
  );
}

/**
 * The route a trip added by hand is marked with (G4c): on Manual add, where a tap opens the map to
 * mark it, and on the screen of the trip saved so, where a tap opens it over the whole screen. Its
 * line red as a trip's, From green, To red, the points on the way white. Without a whole route
 * (Manual add before both ends are set) the map shows `empty` with `hint` over it.
 */
export function MarksCard({
  plan,
  empty,
  hint,
  label,
  onOpen,
  testID,
}: {
  plan: Plan;
  /** Where the map stands without a whole route. */
  empty: MapView;
  /** Said over a map without a whole route ("Tap to mark the route"). */
  hint?: string;
  label: string;
  onOpen: () => void;
  testID: string;
}) {
  const theme = useTheme();
  const view = planView(plan);
  const opening = view ?? empty;
  return (
    <MapCard label={label} hint={hint ?? t("trip.route.hint")} onOpen={onOpen} testID={testID}>
      <RutsaMap
        // The camera's first view is read once: a new route, or the last place read after the
        // first draw, draws the map again where it should stand.
        key={JSON.stringify(opening)}
        style={{ flex: 1 }}
        opening={opening}
        plan={planFeatures(plan)}
        interactive={false}
      />
      {view === null && hint !== undefined ? (
        <View
          pointerEvents="none"
          style={{
            position: "absolute",
            left: theme.space[3],
            right: theme.space[3],
            bottom: theme.space[3],
            alignItems: "center",
          }}
        >
          <View
            style={{
              paddingHorizontal: theme.space[3],
              paddingVertical: theme.space[2],
              borderRadius: GROUP_RADIUS,
              backgroundColor: theme.c.surface,
            }}
          >
            <Text testID={`${testID}-hint`}>{hint}</Text>
          </View>
        </View>
      ) : null}
    </MapCard>
  );
}
