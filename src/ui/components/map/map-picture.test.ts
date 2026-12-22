import { afterEach, describe, expect, test, vi } from "vite-plus/test";

/** MapLibre's static image is a stand-in: each test says what the phone answers, or that it does not. */
const createImage = vi.fn<(options: Record<string, unknown>) => Promise<string>>();
vi.mock("@maplibre/maplibre-react-native", () => ({ StaticMapImageManager: { createImage } }));

const { drawMapPicture, PICTURE_WAIT_MS } = await import("./map-picture.ts");

const STYLE = { version: 8 as const, sources: {}, layers: [] };
const CAMERA = { center: [18.05, 59.32] as const, zoom: 12.5 };
const SIZE = { width: 600, height: 280 };

afterEach(() => {
  createImage.mockReset();
  vi.useRealTimers();
});

describe("the map of a trip as a picture", () => {
  test("asks MapLibre for a PNG of the style, seen by the camera, without its logo", async () => {
    createImage.mockResolvedValue("data:image/png;base64,AAAA");
    expect(await drawMapPicture(STYLE, CAMERA, SIZE)).toBe("data:image/png;base64,AAAA");
    expect(createImage).toHaveBeenCalledWith({
      mapStyle: STYLE,
      center: [18.05, 59.32],
      zoom: 12.5,
      width: 600,
      height: 280,
      output: "base64",
      logo: false,
    });
  });

  test("a picture MapLibre could not draw is none", async () => {
    createImage.mockRejectedValue(new Error("offline"));
    expect(await drawMapPicture(STYLE, CAMERA, SIZE)).toBeNull();
  });

  test("a picture that never comes (Android offline) is given up after the wait", async () => {
    vi.useFakeTimers();
    createImage.mockReturnValue(new Promise(() => {}));
    const drawn = drawMapPicture(STYLE, CAMERA, SIZE);
    await vi.advanceTimersByTimeAsync(PICTURE_WAIT_MS - 1);
    let done = false;
    void drawn.then(() => (done = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(await drawn).toBeNull();
  });
});
