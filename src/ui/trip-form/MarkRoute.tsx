import { Button, useInsets, useTheme, useWords } from "@obop/ui-native";
import { useEffect, useRef, useState } from "react";
import { BackHandler, View } from "react-native";
import type { Place } from "../../core/places.ts";
import { formatKm } from "../../core/present.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { MapButton } from "../components/MapButton.tsx";
import { PickedCard } from "../components/PickedCard.tsx";
import { PlanBar } from "../components/PlanBar.tsx";
import { SearchBar, SearchPanel } from "../components/SearchPanel.tsx";
import { RutsaMap, type MapCamera } from "../components/map/RutsaMap.tsx";
import { hiddenWhile } from "../components/Screen.tsx";
import { GROUP_RADIUS, MAP_BUTTON } from "../look.ts";
import { FOUND_ZOOM, GLIDE_MS, type View as MapView } from "../view/map-camera.ts";
import {
  markNext,
  NO_PLAN,
  planFeatures,
  planPoints,
  planShown,
  planText,
  planView,
  removeStop,
  stopTitle,
  undoMark,
  type Plan,
  type PlanWords,
  type StopRef,
} from "../view/map-plan.ts";
import { placeFeatures } from "../view/map-places.ts";
import type { LngLat } from "../view/map-route.ts";
import type { MapSearch, SearchRow } from "../view/search-view.ts";

/**
 * The map over the whole of Manual add, where its route is marked (G4c, docs/spec.md 15.4). A tap
 * on the map sets the next point: the first is From, each after it the new To, and the To before
 * it becomes a point on the way; a tap on a saved place sets the point at the place. The line goes
 * through the points, red as a trip's, and the bar over the top says From, To and the km, with a
 * cross that clears the route. A tap on a point offers Remove point; Undo takes the last point
 * away. Back (the round button, or the system's) goes back to the form, which keeps what was
 * typed: the map lies over it, and the form stays as it was under it.
 *
 * Over the bar of the route the search of the map (G5b): a row picked sets the next point at once,
 * as a tap does, called by the result's name, which goes into From or To; the map flies to it. A
 * tap on the map asks for no address: the points of Manual add are the places of a trip, which are
 * not sent (G5). The screen holds the search (`useMapSearch`), since this layer reaches no network.
 *
 * The map does not ask for the phone's position: Manual add works without location (US-18 AC1).
 */
export function MarkRoute({
  plan,
  onChange,
  onClose,
  empty,
  places,
  search,
}: {
  plan: Plan;
  onChange: (plan: Plan) => void;
  onClose: () => void;
  /** Where the map opens without a whole route: the last place of the last trip, or Stockholm. */
  empty: MapView;
  places: readonly Place[];
  /** The search of the map, held by the screen. */
  search: MapSearch;
}) {
  const theme = useTheme();
  const insets = useInsets();
  const words = useWords();
  // The point whose card is shown, `null` while none is.
  const [picked, setPicked] = useState<StopRef | null>(null);
  // Where the camera opens: the route as it was when the map was opened, read once.
  const [opening] = useState(() => planView(plan) ?? empty);
  const camera = useRef<MapCamera>(null);
  // How high the search bar and the bar of the route stand, as last drawn: the attribution stays
  // under them (issue #8).
  const [barsHeight, setBarsHeight] = useState(2 * MAP_BUTTON + theme.space[2]);

  // The system's Back closes the map, not Manual add under it: added after the stack's own
  // listener, this one is asked first.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  const planWords: PlanWords = {
    from: t("plan.from"),
    to: t("plan.to"),
    via: t("plan.via"),
    missing: "?",
    point: t("plan.point"),
    km: (metres) => formatKm(metres, LANGUAGE),
  };

  const mark = (next: Plan) => {
    setPicked(null);
    onChange(next);
  };

  /** A row of the search picked: the next point, by its name, and the map flies to it. */
  const pickRow = (row: SearchRow) => {
    search.close();
    const at: LngLat =
      row.kind === "place"
        ? [row.place.lon, row.place.lat]
        : [row.result.at.lon, row.result.at.lat];
    mark(markNext(plan, at, row.kind === "place" ? row.place.name : row.result.name));
    camera.current?.easeTo({ center: [at[0], at[1]], zoom: FOUND_ZOOM, duration: GLIDE_MS });
  };

  const top = insets.top + theme.space[2];
  const side = { left: insets.left + theme.space[3], right: insets.right + theme.space[3] };

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        backgroundColor: theme.c.bg,
      }}
      testID="mark-route"
    >
      <RutsaMap
        style={{ flex: 1 }}
        opening={opening}
        // Under the search bar and the bar of the route.
        inset={{ top: top + 2 * MAP_BUTTON + theme.space[4], bottom: insets.bottom }}
        attributionTop={top + barsHeight + theme.space[2]}
        cameraRef={camera}
        // Under the search, the map and its bars are not read out (issue #8).
        covered={search.open}
        onCameraChange={search.onCameraChange}
        places={placeFeatures(places)}
        plan={planFeatures(plan)}
        onPress={(at) => {
          // A tap beside the card of a point closes it and sets nothing.
          if (picked !== null) setPicked(null);
          else mark(markNext(plan, at));
        }}
        onPlacePress={(id) => {
          const place = places.find((p) => p.id === id);
          if (place !== undefined) mark(markNext(plan, [place.lon, place.lat]));
        }}
        onStopPress={setPicked}
        testID="mark-map"
      />

      <View
        pointerEvents="box-none"
        style={{ position: "absolute", top, ...side, gap: theme.space[2] }}
        {...hiddenWhile(search.open)}
        onLayout={(event) => setBarsHeight(event.nativeEvent.layout.height)}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <MapButton icon="back" label={words.back} onPress={onClose} testID="mark-back" />
          <View style={{ flex: 1 }}>
            <SearchBar onOpen={search.show} />
          </View>
        </View>
        <PlanBar
          text={planText(plan, places, planWords)}
          note={planPoints(plan).length < 2 ? t("mark.hint") : null}
          onClose={() => mark(NO_PLAN)}
        />
      </View>

      <View
        style={{ position: "absolute", bottom: insets.bottom + theme.space[3], ...side }}
        {...hiddenWhile(search.open)}
      >
        {picked !== null ? (
          <PickedCard
            title={stopTitle(plan, picked, places, planWords)}
            rows={[
              [
                {
                  label: t("plan.remove"),
                  onPress: () => mark(removeStop(plan, picked)),
                  testID: "mark-remove",
                },
              ],
            ]}
            testID="mark-stop"
          />
        ) : planShown(plan) ? (
          <View
            style={{
              alignSelf: "center",
              padding: theme.space[2],
              borderRadius: GROUP_RADIUS,
              backgroundColor: theme.c.surface,
            }}
          >
            <Button
              label={t("mark.undo")}
              variant="secondary"
              onPress={() => mark(undoMark(plan))}
              testID="mark-undo"
            />
          </View>
        ) : null}
      </View>

      {/* The search over the whole map, the keyboard up (G5b); its Back closes it first. */}
      {search.open ? (
        <SearchPanel
          typed={search.typed}
          onType={search.type}
          rows={search.rows}
          note={search.note}
          onPick={pickRow}
          onClose={search.close}
          top={top}
          bottom={insets.bottom}
          side={side}
        />
      ) : null}
    </View>
  );
}
