import {
  Camera,
  GeoJSONSource,
  Layer,
  Map,
  ViewAnnotation,
  type CameraRef,
} from "@maplibre/maplibre-react-native";
import type { ReactElement, Ref } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { t } from "../../../i18n/index.ts";
import { hiddenWhile } from "../Screen.tsx";
import {
  MAP_DARK,
  MAP_END,
  MAP_ME,
  MAP_ME_RING,
  MAP_PAUSE,
  MAP_PLACE,
  MAP_ROUTE,
  MAP_START,
} from "../../look.ts";
import type { View } from "../../view/map-camera.ts";
import type { End, PlaceFeatures } from "../../view/map-places.ts";
import { placeUnder, stopOf, type PlanFeatures, type StopRef } from "../../view/map-plan.ts";
import type { LngLat, RouteEnds, RouteLines } from "../../view/map-route.ts";
import { MAP_FONTS, mapStyle } from "../../view/map-style.ts";

/**
 * The map's camera, for the screen that moves it (`easeTo`, `jumpTo`): MapLibre's own, named here
 * so that no screen imports MapLibre.
 */
export type MapCamera = CameraRef;

/**
 * The style is built once: a new object on every draw would make MapLibre load the style again.
 * The app is dark (`App.tsx`); the light palette `MAP_LIGHT` comes with the choice of a theme.
 */
const STYLE = mapStyle(MAP_DARK);

/** The width of the route's line, in dp, as the line of a route in a navigation app. */
export const ROUTE_WIDTH = 5;

/** The radius of the start and the end of a route, with the white ring of the phone's dot. */
export const END_RADIUS = 6;

/** The width of a pause's dashed line, and its dashes (in widths). */
export const PAUSE_WIDTH = 2;
export const PAUSE_DASH = [2, 2];

/** How much of a marked route shows while a trip records over it: it lies under the trip's line. */
export const PLAN_DIM = 0.35;

/** The radius of a point on the way of a marked route: smaller than its ends. */
export const VIA_RADIUS = 4.5;

/** The radius of a saved place's dot, and the size of its name. */
export const PLACE_RADIUS = 5;
export const PLACE_LABEL_SIZE = 12;

/** The radius of the phone's dot and of its white ring, in dp. */
export const ME_RADIUS = 7;
export const ME_RING = 2.5;

/** The space round the attribution button: from the top right corner, under what lies over it. */
const ATTRIBUTION_GAP = 8;

/** A point as GeoJSON, for a source of MapLibre. */
function point(at: LngLat, properties: Record<string, string> = {}) {
  return {
    type: "Feature" as const,
    properties,
    geometry: { type: "Point" as const, coordinates: [at[0], at[1]] },
  };
}

/** The camera's first view, as MapLibre takes it: a place and a zoom, or a box with space round it. */
function initialView(opening: View) {
  if ("bounds" in opening) {
    const p = opening.padding;
    return {
      bounds: [...opening.bounds] as [number, number, number, number],
      padding: { top: p, right: p, bottom: p, left: p },
    };
  }
  return { center: [opening.center[0], opening.center[1]] as [number, number], zoom: opening.zoom };
}

/** The space the map keeps at its edges for what lies over it. */
export interface MapInset {
  top: number;
  bottom: number;
}

/**
 * Rutsa's map (G1 and G2, docs/spec.md 15.4): MapLibre with the style of `view/map-style.ts`, the
 * route of a trip (one line per segment, `view/map-route.ts`) and the phone's position. This folder
 * is the only place that imports MapLibre (`src/layers.test.ts`), so the library stays behind one
 * door and can be moved into a package of obop as it is.
 *
 * The attribution button stays: the data's licence asks for it. MapLibre's logo, compass and scale
 * bar are off, and so is tilting with two fingers, which a map of trips does not need. `inset`
 * keeps the middle of the map clear of what lies over its edges (the banners at the top, the sheet
 * and the switcher at the bottom), so a position in the middle is in the middle of what is seen.
 *
 * Nothing here asks for the location: MapLibre's own user location (`UserLocation`, its
 * `LocationManager`, the camera's `trackUserLocation`) would ask the system for it on iOS before
 * Rutsa's explanation (`screens/Permissions.tsx`). The position comes from Rutsa's own location
 * code (`position`), and `src/layers.test.ts` keeps those names out.
 */
export function RutsaMap({
  opening,
  route,
  ends = null,
  pauses,
  position = null,
  interactive = true,
  inset = { top: 0, bottom: 0 },
  attributionTop = inset.top,
  covered = false,
  places,
  annotation = null,
  plan,
  planDim = false,
  cameraRef,
  onReady,
  onUserMove,
  onCameraChange,
  onLongPress,
  onPress,
  onPlacePress,
  onEndPress,
  onStopPress,
  style,
  testID,
}: {
  /** Where the map opens; later moves go through `cameraRef`. */
  opening: View;
  /** The lines of a route; none drawn without. */
  route?: RouteLines;
  /** The start (green) and the end (red) of a route (G3). */
  ends?: RouteEnds | null;
  /** The pauses of a route, thin and dashed (G3). */
  pauses?: RouteLines;
  /** The phone's position; no dot without. */
  position?: LngLat | null;
  /**
   * `false`: a picture that takes no gesture (the card of a trip's route, G3, on a screen that
   * scrolls; a tap on it is the card's).
   */
  interactive?: boolean;
  inset?: MapInset;
  /**
   * Where the attribution button stands from the top, under all that lies over the map's top edge
   * (the banners, the search bar, the bar of a marked route), which may be more than `inset.top`
   * (issue #8): the data's licence asks for it to be seen.
   */
  attributionTop?: number;
  /** A layer lies over the map (a search): a screen reader skips the map (issue #8). */
  covered?: boolean;
  /** The saved places, a dot and the name of each (G4). */
  places?: PlaceFeatures;
  /**
   * Something drawn at a place of the map, over everything (G4): the pin of a long press with its
   * buttons, or the words over a route's end. Its bottom middle stands on the place. `id` names
   * what it shows: a new one draws it anew, since the view MapLibre puts on the map keeps the size
   * and place of what it drew first (a saved place's name came out where the pin had been, issue #13).
   */
  annotation?: { id: string; at: LngLat; content: ReactElement } | null;
  /** A route marked by hand (G4b): its line, red as a trip's, and its points. */
  plan?: PlanFeatures;
  /** `true` while a trip records: the marked route fades under the trip's own line. */
  planDim?: boolean;
  cameraRef?: Ref<MapCamera>;
  /**
   * The style is loaded and the camera is on the map: a move of the camera asked before is lost
   * (MapLibre drops it), so a screen moves it only after this (issue #8).
   */
  onReady?: () => void;
  /** The driver moved the map with a finger (not a move of the camera by the app). */
  onUserMove?: () => void;
  /** The map came to rest, where its middle is (G5: a search looks near it). */
  onCameraChange?: (center: LngLat) => void;
  /** A long press on the map, where (G4). */
  onLongPress?: (at: LngLat) => void;
  /**
   * A tap on the map where nothing of its own is, where (G4: it closes what a tap opened; G4c: it
   * sets the next point of a route marked by hand).
   */
  onPress?: (at: LngLat) => void;
  /** A tap on a saved place, by its id (G4). */
  onPlacePress?: (id: string) => void;
  /** A tap on the start or the end of a route (G4). */
  onEndPress?: (end: End) => void;
  /** A tap on a point of the marked route, which one (G4b). */
  onStopPress?: (stop: StopRef) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Map
      style={style}
      mapStyle={STYLE}
      attribution
      attributionPosition={{ top: attributionTop + ATTRIBUTION_GAP, right: ATTRIBUTION_GAP }}
      tintColor={MAP_DARK.label}
      logo={false}
      compass={false}
      scaleBar={false}
      touchPitch={false}
      dragPan={interactive}
      touchZoom={interactive}
      doubleTapZoom={interactive}
      doubleTapHoldZoom={interactive}
      touchRotate={interactive}
      // On Android a TextureView, not the default SurfaceView: the sheet, the buttons and the banners
      // lie over the map, and over a SurfaceView Android drew part of a view with a shadow under it.
      androidView="texture"
      contentInset={{ top: inset.top, bottom: inset.bottom, left: 0, right: 0 }}
      onDidFinishLoadingStyle={() => onReady?.()}
      onRegionWillChange={(event) => {
        if (event.nativeEvent.userInteraction) onUserMove?.();
      }}
      onRegionDidChange={(event) => {
        const [lon, lat] = event.nativeEvent.center;
        onCameraChange?.([lon, lat]);
      }}
      onLongPress={(event) => {
        const [lon, lat] = event.nativeEvent.lngLat;
        onLongPress?.([lon, lat]);
      }}
      onPress={(event) => {
        const [lon, lat] = event.nativeEvent.lngLat;
        onPress?.([lon, lat]);
      }}
      accessibilityLabel={t("map.label")}
      {...hiddenWhile(covered)}
      {...(testID === undefined ? {} : { testID })}
    >
      <Camera
        {...(cameraRef === undefined ? {} : { ref: cameraRef })}
        initialViewState={initialView(opening)}
      />
      {/*
        The line of a marked route under the places, and in a source of its own that takes no tap:
        MapLibre on Android gives a tap to the topmost source it hits only, so a place under the
        line is tapped, and a tap on the line alone is the map's (issue #8).
      */}
      {plan === undefined ? null : (
        <GeoJSONSource id="plan-route" data={plan}>
          <Layer
            id="plan-line"
            type="line"
            filter={["==", ["geometry-type"], "LineString"]}
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{
              "line-color": MAP_ROUTE,
              "line-width": ROUTE_WIDTH,
              "line-opacity": planDim ? PLAN_DIM : 1,
            }}
          />
        </GeoJSONSource>
      )}
      {/* The saved places under the route, so a start or an end at a place is seen and tapped. */}
      {places === undefined ? null : (
        <GeoJSONSource
          id="places"
          data={places}
          onPress={(event) => {
            event.stopPropagation();
            const id = event.nativeEvent.features[0]?.properties?.id;
            if (typeof id === "string") onPlacePress?.(id);
          }}
        >
          <Layer
            id="place-dot"
            type="circle"
            paint={{
              "circle-radius": PLACE_RADIUS,
              "circle-color": MAP_PLACE,
              "circle-stroke-width": ME_RING,
              "circle-stroke-color": MAP_ME_RING,
            }}
          />
          <Layer
            id="place-name"
            type="symbol"
            layout={{
              "text-field": ["get", "name"],
              "text-font": [...MAP_FONTS.bold],
              "text-size": PLACE_LABEL_SIZE,
              "text-offset": [0, 1.2],
              "text-anchor": "top",
            }}
            paint={{
              "text-color": MAP_PLACE,
              "text-halo-color": MAP_DARK.labelHalo,
              "text-halo-width": 1.4,
            }}
          />
        </GeoJSONSource>
      )}
      {/* The points of the marked route over the places and under the trip's own line. */}
      {plan === undefined ? null : (
        <GeoJSONSource
          id="plan"
          data={plan}
          onPress={(event) => {
            const stop =
              event.nativeEvent.features
                .map((feature) => stopOf(feature.properties ?? undefined))
                .find((hit) => hit !== null) ?? null;
            if (stop === null) return;
            event.stopPropagation();
            // A point set at a saved place covers it: the tap is the place's (a round trip ends at
            // its start), but for the last point, whose place marked again would add nothing.
            const place = stop.kind === "to" ? null : placeUnder(plan, places, stop);
            if (place !== null && onPlacePress !== undefined) onPlacePress(place);
            else onStopPress?.(stop);
          }}
        >
          <Layer
            id="plan-stops"
            type="circle"
            filter={["==", ["geometry-type"], "Point"]}
            paint={{
              "circle-radius": ["match", ["get", "kind"], "via", VIA_RADIUS, END_RADIUS],
              "circle-color": [
                "match",
                ["get", "kind"],
                "from",
                MAP_START,
                "to",
                MAP_END,
                MAP_ME_RING,
              ],
              "circle-stroke-width": ME_RING,
              "circle-stroke-color": ["match", ["get", "kind"], "via", MAP_ROUTE, MAP_ME_RING],
              "circle-opacity": planDim ? PLAN_DIM : 1,
              "circle-stroke-opacity": planDim ? PLAN_DIM : 1,
            }}
          />
        </GeoJSONSource>
      )}
      {pauses === undefined ? null : (
        <GeoJSONSource id="pauses" data={pauses}>
          <Layer
            id="pause-line"
            type="line"
            layout={{ "line-cap": "round" }}
            paint={{
              "line-color": MAP_PAUSE,
              "line-width": PAUSE_WIDTH,
              "line-dasharray": PAUSE_DASH,
            }}
          />
        </GeoJSONSource>
      )}
      {route === undefined ? null : (
        <GeoJSONSource id="route" data={route}>
          <Layer
            id="route-line"
            type="line"
            layout={{ "line-cap": "round", "line-join": "round" }}
            paint={{ "line-color": MAP_ROUTE, "line-width": ROUTE_WIDTH }}
          />
        </GeoJSONSource>
      )}
      {ends === null ? null : (
        <GeoJSONSource
          id="ends"
          onPress={(event) => {
            // The end, not the map under it: the tap does not reach the map's onPress.
            event.stopPropagation();
            const end = event.nativeEvent.features[0]?.properties?.end;
            if (end === "start" || end === "end") onEndPress?.(end);
          }}
          data={{
            type: "FeatureCollection",
            features: [point(ends.start, { end: "start" }), point(ends.end, { end: "end" })],
          }}
        >
          <Layer
            id="route-ends"
            type="circle"
            paint={{
              "circle-radius": END_RADIUS,
              "circle-color": ["match", ["get", "end"], "start", MAP_START, MAP_END],
              "circle-stroke-width": ME_RING,
              "circle-stroke-color": MAP_ME_RING,
            }}
          />
        </GeoJSONSource>
      )}
      {position === null ? null : (
        <GeoJSONSource id="me" data={point(position)}>
          <Layer
            id="me-dot"
            type="circle"
            paint={{
              "circle-radius": ME_RADIUS,
              "circle-color": MAP_ME,
              "circle-stroke-width": ME_RING,
              "circle-stroke-color": MAP_ME_RING,
            }}
          />
        </GeoJSONSource>
      )}
      {annotation === null ? null : (
        <ViewAnnotation
          key={annotation.id}
          id={`annotation-${annotation.id}`}
          lngLat={[annotation.at[0], annotation.at[1]]}
          anchor="bottom"
        >
          {annotation.content}
        </ViewAnnotation>
      )}
    </Map>
  );
}
