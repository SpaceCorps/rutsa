import type { StyleSpecification } from "@maplibre/maplibre-gl-style-spec";
import { StaticMapImageManager } from "@maplibre/maplibre-react-native";
import type { PictureCamera } from "../../view/map-picture.ts";

/**
 * How long the picture may take. MapLibre on Android never answers when the tiles cannot be loaded
 * (it only logs the error), so the PDF waits this long at most and is then made without the map.
 */
export const PICTURE_WAIT_MS = 10_000;

/**
 * The map in `style` as a PNG (`data:image/png;base64,…`), seen by `camera`, `size` in dp and drawn
 * at the phone's density, without MapLibre's logo; `null` when it could not be drawn in
 * `waitMs` (offline, a server that does not answer). Nothing is shown on the screen meanwhile.
 */
export async function drawMapPicture(
  style: StyleSpecification,
  camera: PictureCamera,
  size: { width: number; height: number },
  waitMs = PICTURE_WAIT_MS,
): Promise<string | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), waitMs);
  });
  const drawn = StaticMapImageManager.createImage({
    mapStyle: style,
    center: [camera.center[0], camera.center[1]],
    zoom: camera.zoom,
    width: size.width,
    height: size.height,
    output: "base64",
    logo: false,
  }).then(
    (data) => data,
    () => null,
  );
  try {
    return await Promise.race([drawn, late]);
  } finally {
    clearTimeout(timer);
  }
}
