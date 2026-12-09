import { Banner, Button, Text, useInsets, useTheme, useWords } from "@obop/ui-native";
import { useRef, useState } from "react";
import { View } from "react-native";
import { wayTooLong } from "../../core/gaps.ts";
import { formatKm, phoneTimeZone } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { answerGap } from "../../native/actions.ts";
import { MapButton } from "../components/MapButton.tsx";
import { PickedCard } from "../components/PickedCard.tsx";
import { PlanBar } from "../components/PlanBar.tsx";
import { Screen } from "../components/Screen.tsx";
import { SearchBar, SearchPanel } from "../components/SearchPanel.tsx";
import { RutsaMap, type MapCamera } from "../components/map/RutsaMap.tsx";
import { useMapSearch } from "../hooks/geocode.ts";
import { usePlaces } from "../hooks/places.ts";
import { useGaps, useRoute, useTrips } from "../hooks/trips.ts";
import { GROUP_RADIUS, MAP_BUTTON } from "../look.ts";
import { gapPlan, gapRoute, gapTimes, wayOf } from "../view/gap-view.ts";
import { FOUND_ZOOM, GLIDE_MS } from "../view/map-camera.ts";
import {
  addVia,
  planFeatures,
  planMeters,
  planView,
  removeStop,
  stopTitle,
  undoVia,
  type Plan,
  type PlanWords,
} from "../view/map-plan.ts";
import { placeFeatures } from "../view/map-places.ts";
import type { LngLat } from "../view/map-route.ts";
import type { Nav } from "../view/router.ts";
import type { SearchRow } from "../view/search-view.ts";

/**
 * The way across a gap in a recording, marked on the map (G6b, docs/spec.md 15.4), from Mark the
 * way of the question of a gap. The map opens on the gap, over the route of the trip: From at the
 * last position before it and To at the first after it, fixed, so the way joins the recorded
 * line. A tap adds a point on the way, before To; a tap on a saved place adds it at the place, a
 * row of the search at the row's place; a tap on a point on the way offers Remove point, Undo takes
 * the last one away, the cross of the bar takes them all. The bar says when the gap was and the
 * length of the way. Save answers the gap with the way, whose km then count in the trip (straight
 * lines until a routing service draws the roads); without a point on the way it keeps the straight
 * line. Back leaves the gap as it was. A tap asks for no address: the points are a trip's.
 */
export function GapWay({
  store,
  nav,
  id,
  seq,
}: {
  store: TripRepository;
  nav: Nav;
  id: string;
  seq: number;
}) {
  const theme = useTheme();
  const insets = useInsets();
  const words = useWords();
  const { trips } = useTrips(store);
  const trip = trips.find((x) => x.id === id) ?? null;
  const gaps = useGaps(store, id, trip?.state ?? null);
  const gap = gaps.find((g) => g.seq === seq) ?? null;
  const points = useRoute(store, id, trip?.state ?? null);
  const places = usePlaces();
  const search = useMapSearch(places);
  const camera = useRef<MapCamera>(null);
  // The way being marked: the gap's as stored, once it is read.
  const [plan, setPlan] = useState<Plan | null>(null);
  if (plan === null && gap !== null) setPlan(gapPlan(gap));
  // The point on the way whose card is shown, `null` while none is.
  const [picked, setPicked] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    setProblem(null);
    setPlan(next);
  };

  /** A row of the search picked: a point on the way at it, by its name, and the map flies there. */
  const pickRow = (row: SearchRow) => {
    search.close();
    if (plan === null) return;
    const at: LngLat =
      row.kind === "place"
        ? [row.place.lon, row.place.lat]
        : [row.result.at.lon, row.result.at.lat];
    mark(addVia(plan, at, row.kind === "place" ? row.place.name : row.result.name));
    camera.current?.easeTo({ center: [at[0], at[1]], zoom: FOUND_ZOOM, duration: GLIDE_MS });
  };

  const save = () => {
    if (gap === null || plan === null) return;
    const way = wayOf(plan);
    if (wayTooLong({ ...gap, way })) {
      setProblem(t("gapway.far"));
      return;
    }
    setSaving(true);
    setProblem(null);
    answerGap(id, seq, "marked", way).then(
      () => nav.back(),
      (error: unknown) => {
        setSaving(false);
        setProblem(t(error instanceof RangeError ? "gapway.far" : "gapway.failed"));
      },
    );
  };

  const top = insets.top + theme.space[2];
  const side = { left: insets.left + theme.space[3], right: insets.right + theme.space[3] };
  const opening = plan === null ? null : planView(plan);
  // The trip's route around it. This gap is drawn as the way being marked, under the plan's line,
  // so no dashed line of the gap shows under it.
  const lines = gapRoute(
    points,
    gaps.map((g) =>
      g.seq === seq && plan !== null ? { ...g, answer: "marked" as const, way: wayOf(plan) } : g,
    ),
  );

  return (
    <Screen bare title={t("gapway.title")}>
      {opening === null || plan === null ? null : (
        <RutsaMap
          style={{ flex: 1 }}
          opening={opening}
          route={lines.route}
          pauses={lines.pauses}
          // Under the search bar and the bar of the way (two lines with its hint), and over Save.
          inset={{ top: top + 4 * MAP_BUTTON, bottom: insets.bottom + 2 * MAP_BUTTON }}
          cameraRef={camera}
          onCameraChange={search.onCameraChange}
          places={placeFeatures(places)}
          plan={planFeatures(plan)}
          onPress={(at) => {
            // A tap beside the card of a point closes it and adds nothing.
            if (picked !== null) setPicked(null);
            else mark(addVia(plan, at));
          }}
          onPlacePress={(placeId) => {
            const place = places.find((p) => p.id === placeId);
            if (place !== undefined) mark(addVia(plan, [place.lon, place.lat]));
          }}
          // The ends are fixed: only a point on the way has a card.
          onStopPress={(stop) => setPicked(stop.kind === "via" ? stop.index : null)}
          testID="gap-map"
        />
      )}

      <View
        pointerEvents="box-none"
        style={{ position: "absolute", top, ...side, gap: theme.space[2] }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
          <MapButton icon="back" label={words.back} onPress={nav.back} testID="gap-back" />
          <View style={{ flex: 1 }}>
            <SearchBar onOpen={search.show} />
          </View>
        </View>
        {gap === null || plan === null ? (
          trip !== null && gaps.length > 0 ? (
            <Text tone="muted" testID="gap-notfound">
              {t("gapway.notfound")}
            </Text>
          ) : null
        ) : (
          <PlanBar
            text={t("gapway.bar", {
              times: gapTimes(gap, LANGUAGE, phoneTimeZone()),
              distance: formatKm(planMeters(plan) ?? 0, LANGUAGE),
            })}
            note={plan.via.length === 0 ? t("gapway.hint") : null}
            onClose={() => mark({ ...plan, via: [] })}
          />
        )}
        {problem === null ? null : <Banner tone="danger" title={problem} testID="gap-problem" />}
      </View>

      {plan === null ? null : (
        <View style={{ position: "absolute", bottom: insets.bottom + theme.space[3], ...side }}>
          {picked !== null ? (
            <PickedCard
              title={stopTitle(plan, { kind: "via", index: picked }, places, planWords)}
              rows={[
                [
                  {
                    label: t("plan.remove"),
                    onPress: () => mark(removeStop(plan, { kind: "via", index: picked })),
                    testID: "gap-remove",
                  },
                ],
              ]}
              testID="gap-stop"
            />
          ) : (
            <View
              style={{
                flexDirection: "row",
                justifyContent: "center",
                gap: theme.space[2],
                padding: theme.space[2],
                borderRadius: GROUP_RADIUS,
                backgroundColor: theme.c.surface,
                alignSelf: "center",
              }}
            >
              {plan.via.length === 0 ? null : (
                <Button
                  label={t("mark.undo")}
                  variant="secondary"
                  onPress={() => mark(undoVia(plan))}
                  testID="gap-undo"
                />
              )}
              <Button label={t("common.save")} onPress={save} busy={saving} testID="gap-save" />
            </View>
          )}
        </View>
      )}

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
    </Screen>
  );
}
