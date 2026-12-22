import { afterEach, describe, expect, test, vi } from "vite-plus/test";
import { addressAt, searchPlaces } from "./geocoder.ts";

/** One Photon feature: a place called Örebro. */
const ANSWER = {
  features: [
    {
      geometry: { coordinates: [15.2134, 59.2741] },
      properties: { name: "Örebro", country: "Sweden" },
    },
  ],
};

/**
 * `fetch` answering `body` with `status`; `during` runs while the answer comes (before `fetch`
 * resolves) or while its body is read (before `json` resolves).
 */
function answer(
  body: unknown,
  { status = 200, during }: { status?: number; during?: { at: "fetch" | "json"; run: () => void } },
) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (during?.at === "fetch") during.run();
      return {
        ok: status >= 200 && status < 300,
        status,
        json: async () => {
          if (during?.at === "json") during.run();
          return body;
        },
      };
    }),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the geocoder (G5)", () => {
  test("gives what Photon found", async () => {
    answer(ANSWER, {});
    const got = await searchPlaces("Örebro", null, "en", new AbortController().signal);
    expect(got.kind).toBe("ok");
    expect(got.kind === "ok" ? got.results.map((r) => r.name) : []).toEqual(["Örebro"]);
  });

  test("a refusal is failed, no network is offline", async () => {
    answer({}, { status: 429 });
    expect(await searchPlaces("Örebro", null, "en", new AbortController().signal)).toEqual({
      kind: "failed",
    });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new TypeError("Network request failed");
      }),
    );
    expect(await searchPlaces("Örebro", null, "en", new AbortController().signal)).toEqual({
      kind: "offline",
    });
  });

  // Issue #8: a request cancelled while its answer came must not be taken for the newer one.
  test.each(["fetch", "json"] as const)(
    "a request cancelled while %s was waited for answers aborted",
    async (at) => {
      const controller = new AbortController();
      answer(ANSWER, { during: { at, run: () => controller.abort() } });
      expect(await searchPlaces("Örebro", null, "en", controller.signal)).toEqual({
        kind: "aborted",
      });
      const pin = new AbortController();
      answer(ANSWER, { during: { at, run: () => pin.abort() } });
      expect(await addressAt({ lat: 59.27, lon: 15.21 }, "en", pin.signal)).toEqual({
        kind: "aborted",
      });
    },
  );

  test("a request cancelled before it goes out sends nothing", async () => {
    answer(ANSWER, {});
    const controller = new AbortController();
    controller.abort();
    expect(await searchPlaces("Örebro", null, "en", controller.signal)).toEqual({
      kind: "aborted",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});
