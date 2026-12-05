import { useInsets, useTheme, useWords } from "@obop/ui-native";
import { useState } from "react";
import { View } from "react-native";
import type { TripRepository } from "../../core/repository.ts";
import { t } from "../../i18n/index.ts";
import { MapButton } from "../components/MapButton.tsx";
import { RutsaMap } from "../components/map/RutsaMap.tsx";
import { Screen } from "../components/Screen.tsx";
import { useRoute, useTrips } from "../hooks/trips.ts";
import { tripView } from "../view/map-camera.ts";
import { pauseLinks, routeEnds, routeLines } from "../view/map-route.ts";
import type { Nav } from "../view/router.ts";

/**
 * The route of a trip over the whole screen (G3, docs/spec.md 15.4), from its card on the trip's
 * screen: the map fitted to its positions, to move and zoom, with its segments, its pauses, its
 * start and its end, and the round Back button at the top left. The route of the open trip grows
 * as positions are stored; the camera stays where the driver put it. The edit of a trip on the map
 * (I2) comes here.
 */
export function TripRoute({ store, nav, id }: { store: TripRepository; nav: Nav; id: string }) {
  const theme = useTheme();
  const insets = useInsets();
  const words = useWords();
  const { trips } = useTrips(store);
  const trip = trips.find((x) => x.id === id) ?? null;
  const points = useRoute(store, trip?.id ?? null, trip?.state ?? null);
  // The camera opens on the route as first read; `initialViewState` is read once.
  const [opening, setOpening] = useState(() => tripView(points));
  if (opening === null && points.length > 0) setOpening(tripView(points));

  const top = insets.top + theme.space[2];
  return (
    <Screen bare title={t("trip.route")}>
      {opening === null ? null : (
        <RutsaMap
          style={{ flex: 1 }}
          opening={opening}
          route={routeLines(points)}
          ends={routeEnds(points)}
          pauses={pauseLinks(points)}
          inset={{ top: top + theme.space[6], bottom: insets.bottom }}
          testID="route-map"
        />
      )}
      <View style={{ position: "absolute", top, left: insets.left + theme.space[3] }}>
        <MapButton icon="back" label={words.back} onPress={nav.back} testID="route-back" />
      </View>
    </Screen>
  );
}
