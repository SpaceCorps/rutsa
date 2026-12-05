import { Camera, GeoJSONSource, Layer, Map, type CameraRef } from "@maplibre/maplibre-react-native";
import type { Ref } from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { t } from "../../../i18n/index.ts";
import { MAP_DARK, MAP_ME, MAP_ME_RING, MAP_ROUTE } from "../../look.ts";
import type { View } from "../../view/map-camera.ts";
import type { LngLat, RouteLines } from "../../view/map-route.ts";
import { mapStyle } from "../../view/map-style.ts";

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

/** The radius of the phone's dot and of its white ring, in dp. */
export const ME_RADIUS = 7;
export const ME_RING = 2.5;

/** The space round the attribution button: from the top right corner, under what lies over it. */
const ATTRIBUTION_GAP = 8;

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
  position = null,
  inset = { top: 0, bottom: 0 },
  cameraRef,
  onUserMove,
  style,
  testID,
}: {
  /** Where the map opens; later moves go through `cameraRef`. */
  opening: View;
  /** The lines of a route; none drawn without. */
  route?: RouteLines;
  /** The phone's position; no dot without. */
  position?: LngLat | null;
  inset?: MapInset;
  cameraRef?: Ref<MapCamera>;
  /** The driver moved the map with a finger (not a move of the camera by the app). */
  onUserMove?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Map
      style={style}
      mapStyle={STYLE}
      attribution
      attributionPosition={{ top: inset.top + ATTRIBUTION_GAP, right: ATTRIBUTION_GAP }}
      tintColor={MAP_DARK.label}
      logo={false}
      compass={false}
      scaleBar={false}
      touchPitch={false}
      // On Android a TextureView, not the default SurfaceView: the sheet, the buttons and the banners
      // lie over the map, and over a SurfaceView Android drew part of a view with a shadow under it.
      androidView="texture"
      contentInset={{ top: inset.top, bottom: inset.bottom, left: 0, right: 0 }}
      onRegionWillChange={(event) => {
        if (event.nativeEvent.userInteraction) onUserMove?.();
      }}
      accessibilityLabel={t("map.label")}
      {...(testID === undefined ? {} : { testID })}
    >
      <Camera
        {...(cameraRef === undefined ? {} : { ref: cameraRef })}
        initialViewState={{ center: [opening.center[0], opening.center[1]], zoom: opening.zoom }}
      />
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
      {position === null ? null : (
        <GeoJSONSource
          id="me"
          data={{
            type: "Feature",
            properties: {},
            geometry: { type: "Point", coordinates: [position[0], position[1]] },
          }}
        >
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
    </Map>
  );
}
