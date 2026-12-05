import { Camera, Map } from "@maplibre/maplibre-react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { t } from "../../../i18n/index.ts";
import { MAP_DARK } from "../../look.ts";
import { mapStyle } from "../../view/map-style.ts";

/** A place on the map: longitude, then latitude, as MapLibre and GeoJSON take them. */
export type LngLat = readonly [longitude: number, latitude: number];

/**
 * The style is built once: a new object on every draw would make MapLibre load the style again.
 * The app is dark (`App.tsx`); the light palette `MAP_LIGHT` comes with the choice of a theme.
 */
const STYLE = mapStyle(MAP_DARK);

/** Where the attribution button sits: the bottom right corner, clear of the rounded edge. */
const ATTRIBUTION = { bottom: 8, right: 8 } as const;

/**
 * Rutsa's map (G1, docs/spec.md 14.3 "The map"): MapLibre with the style of `view/map-style.ts`.
 * This folder is the only place that imports MapLibre (`src/layers.test.ts`), so the library
 * stays behind one door and can be moved into a package of obop as it is.
 *
 * The attribution button stays: the data's licence asks for it. MapLibre's logo, compass and scale
 * bar are off, and so is tilting with two fingers, which a map of trips does not need.
 *
 * Nothing here asks for the location: MapLibre's own user location (`UserLocation`, its
 * `LocationManager`, the camera's `trackUserLocation`) would ask the system for it on iOS before
 * Rutsa's explanation (`screens/Permissions.tsx`), so the app's position comes from Rutsa's own location
 * code (G2), and `src/layers.test.ts` keeps those names out.
 */
export function RutsaMap({
  center,
  zoom,
  style,
  testID,
}: {
  /** Where the map opens. */
  center: LngLat;
  /** How close it opens: 0 is the whole world, 18 a few houses. */
  zoom: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Map
      style={style}
      mapStyle={STYLE}
      attribution
      attributionPosition={ATTRIBUTION}
      tintColor={MAP_DARK.label}
      logo={false}
      compass={false}
      scaleBar={false}
      touchPitch={false}
      accessibilityLabel={t("map.label")}
      {...(testID === undefined ? {} : { testID })}
    >
      <Camera initialViewState={{ center: [center[0], center[1]], zoom }} />
    </Map>
  );
}
