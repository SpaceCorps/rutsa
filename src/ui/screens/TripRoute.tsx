import { useInsets, useTheme, useWords } from "@obop/ui-native";
import { useState } from "react";
import { View } from "react-native";
import { gapCuts } from "../../core/gaps.ts";
import { phoneTimeZone } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { MapBubble } from "../components/MapBubble.tsx";
import { usePlaces } from "../hooks/places.ts";
import { endLabel, placeFeatures, type End } from "../view/map-places.ts";
import { MapButton } from "../components/MapButton.tsx";
import { RutsaMap } from "../components/map/RutsaMap.tsx";
import { Screen } from "../components/Screen.tsx";
import { useGaps, useMarks, useRoute, useTrips } from "../hooks/trips.ts";
import { tripView } from "../view/map-camera.ts";
import { planFeatures, planOf, planView } from "../view/map-plan.ts";
import { pauseLinks, routeEnds, routeLines, routeTimes } from "../view/map-route.ts";
import type { Nav } from "../view/router.ts";

/**
 * The route of a trip over the whole screen (G3, docs/spec.md 15.4), from its card on the trip's
 * screen: the map fitted to its positions, to move and zoom, with its segments, its pauses and the
 * gaps in its recording (G6), its start and its end, and the round Back button at the top left. The
 * route of the open trip grows
 * as positions are stored; the camera stays where the driver put it. A tap on the start or the end
 * says which it is, the saved place it is at and when (G4); a tap elsewhere hides it. The edit of
 * a trip on the map (I2) comes here. A trip added by hand shows the route it was marked with (G4c):
 * its line, From, the points on the way and To, without times.
 */
export function TripRoute({ store, nav, id }: { store: TripRepository; nav: Nav; id: string }) {
  const theme = useTheme();
  const insets = useInsets();
  const words = useWords();
  const { trips } = useTrips(store);
  const trip = trips.find((x) => x.id === id) ?? null;
  const manual = trip?.source === "manual";
  const points = useRoute(store, manual ? null : (trip?.id ?? null), trip?.state ?? null);
  // The gaps in its recording (G6), drawn as its pauses are.
  const cuts = gapCuts(useGaps(store, manual ? null : (trip?.id ?? null), trip?.state ?? null));
  const marks = useMarks(store, manual ? (trip?.id ?? null) : null);
  const plan = planOf(marks);
  const view = manual ? planView(plan) : tripView(points);
  // The camera opens on the route as first read; `initialViewState` is read once.
  const [opening, setOpening] = useState(() => view);
  if (opening === null && view !== null) setOpening(view);

  const places = usePlaces();
  const ends = routeEnds(points);
  // The end whose words are shown over it (G4), `null` while none is.
  const [shown, setShown] = useState<End | null>(null);
  const annotation =
    shown === null || ends === null
      ? null
      : {
          at: shown === "start" ? ends.start : ends.end,
          content: (
            <MapBubble
              title={endLabel(
                shown,
                ends,
                routeTimes(points),
                places,
                { start: t("route.start"), end: t("route.end") },
                LANGUAGE,
                phoneTimeZone(),
              )}
              pin={false}
              testID="route-end"
            />
          ),
        };

  const top = insets.top + theme.space[2];
  return (
    <Screen bare title={t("trip.route")}>
      {opening === null ? null : (
        <RutsaMap
          style={{ flex: 1 }}
          opening={opening}
          {...(manual
            ? { plan: planFeatures(plan) }
            : { route: routeLines(points, cuts), ends, pauses: pauseLinks(points, cuts) })}
          inset={{ top: top + theme.space[6], bottom: insets.bottom }}
          places={placeFeatures(places)}
          annotation={annotation}
          onEndPress={setShown}
          onPress={() => setShown(null)}
          testID="route-map"
        />
      )}
      <View style={{ position: "absolute", top, left: insets.left + theme.space[3] }}>
        <MapButton icon="back" label={words.back} onPress={nav.back} testID="route-back" />
      </View>
    </Screen>
  );
}
