import { describe, expect, test } from "vite-plus/test";
import type { LocationAccess } from "./permission-flow.ts";
import {
  firstStep,
  locateAfterAccess,
  locateFirstStep,
  locateOnReturn,
  notificationsStep,
  stepAfterAccess,
  stepAfterRefusal,
  stepOnReturn,
  waitsForFix,
  type Step,
} from "./permission-flow.ts";

const ALL: LocationAccess[] = ["granted", "approximate", "ask", "blocked", "services_off"];

describe("the first Start", () => {
  test("the explanation comes first, whatever the access, until it has been read", () => {
    for (const access of ALL) expect(firstStep(false, access), access).toBe("disclosure");
  });

  test("once it was read, a granted permission goes straight to the trip", () => {
    expect(firstStep(true, "granted")).toBe("begin");
  });

  test("location allowed on the way to the map: the note to keep the app running comes first, once (issue #13)", () => {
    // Show my location asked for the permission and read the explanation, without the note.
    expect(firstStep(true, "granted", false)).toBe("guide");
    expect(firstStep(true, "granted", true)).toBe("begin");
    // Back from the settings with location allowed: the note too, if it was never shown.
    expect(stepOnReturn("granted", false)).toBe("guide");
    expect(stepOnReturn("granted", true)).toBe("begin");
    // What stands in the way is shown as before.
    expect(firstStep(true, "blocked", false)).toBe("blocked");
    expect(firstStep(false, "granted", false)).toBe("disclosure");
  });

  test("a permission that was never asked shows the explanation again, whose button asks", () => {
    expect(firstStep(true, "ask")).toBe("disclosure");
  });

  test("whatever stands in the way is shown with its way on", () => {
    expect(firstStep(true, "blocked")).toBe("blocked");
    expect(firstStep(true, "approximate")).toBe("approximate");
    expect(firstStep(true, "services_off")).toBe("services");
  });
});

describe("after the system dialog", () => {
  test("allowed: the note to keep the app running, then the trip", () => {
    expect(stepAfterAccess("granted")).toBe("guide");
  });

  test("refused once, refused for good, approximate, switched off", () => {
    expect(stepAfterAccess("ask")).toBe("denied");
    expect(stepAfterAccess("blocked")).toBe("blocked");
    expect(stepAfterAccess("approximate")).toBe("approximate");
    expect(stepAfterAccess("services_off")).toBe("services");
  });
});

describe("when the phone refuses to start", () => {
  test("location switched off: Android reads the permission as granted, the start finds it", () => {
    expect(stepAfterRefusal("services_off", "granted")).toBe("services");
  });

  test("approximate is approximate", () => {
    expect(stepAfterRefusal("approximate", "approximate")).toBe("approximate");
  });

  test("no permission is shown as the access says it now", () => {
    expect(stepAfterRefusal("no_permission", "ask")).toBe("denied");
    expect(stepAfterRefusal("no_permission", "blocked")).toBe("blocked");
  });
});

describe("the notifications of Android 13", () => {
  test("are asked once, after a tap of the driver", () => {
    expect(notificationsStep(false, true)).toBe("ask");
  });

  test("are not asked again once the driver answered, also after a refusal", () => {
    expect(notificationsStep(true, true)).toBe("read");
  });

  test("are never asked on a start that goes on by itself after a return from the settings", () => {
    expect(notificationsStep(false, false)).toBe("read");
    expect(notificationsStep(true, false)).toBe("read");
  });
});

describe("coming back from the settings", () => {
  test("only the steps that send the driver away check again", () => {
    const steps: Step[] = [
      "check",
      "disclosure",
      "denied",
      "blocked",
      "approximate",
      "services",
      "guide",
    ];
    expect(steps.filter(waitsForFix)).toEqual(["denied", "blocked", "approximate", "services"]);
  });

  test("with location allowed the trip starts without another tap", () => {
    expect(stepOnReturn("granted")).toBe("begin");
  });

  test("what still stands in the way stays on the screen", () => {
    expect(stepOnReturn("blocked")).toBe("blocked");
    expect(stepOnReturn("approximate")).toBe("approximate");
    expect(stepOnReturn("services_off")).toBe("services");
    expect(stepOnReturn("ask")).toBe("denied");
  });
});

describe("the way to the position on the map (Show my location)", () => {
  test("the explanation comes first until it has been read, whatever the access", () => {
    for (const access of ALL)
      expect(locateFirstStep(false, access, true), access).toBe("disclosure");
  });

  test("a permission never asked shows the explanation again, whose button asks", () => {
    expect(locateFirstStep(true, "ask", true)).toBe("disclosure");
  });

  test("allowed, precise or approximate, with location on: back to the map at once", () => {
    expect(locateFirstStep(true, "granted", true)).toBe("done");
    // An approximate position shows where the phone is, though it cannot record a trip.
    expect(locateFirstStep(true, "approximate", true)).toBe("done");
  });

  test("allowed but location off for the whole phone (as Android reads it): the settings of location", () => {
    expect(locateFirstStep(true, "granted", false)).toBe("services");
    expect(locateFirstStep(true, "approximate", false)).toBe("services");
    expect(locateFirstStep(true, "services_off", false)).toBe("services");
  });

  test("refused, once or for good: the way on for each", () => {
    expect(locateAfterAccess("ask", true)).toBe("denied");
    expect(locateAfterAccess("blocked", true)).toBe("blocked");
    expect(locateFirstStep(true, "blocked", true)).toBe("blocked");
  });

  test("after the system dialog: allowed ends the way, refused shows what stands in it", () => {
    expect(locateAfterAccess("granted", true)).toBe("done");
    expect(locateAfterAccess("approximate", true)).toBe("done");
    expect(locateAfterAccess("ask", true)).toBe("denied");
  });

  test("back from the settings: allowed now ends the way without another tap", () => {
    expect(locateOnReturn("granted", true)).toBe("done");
    expect(locateOnReturn("blocked", true)).toBe("blocked");
    expect(locateOnReturn("granted", false)).toBe("services");
  });

  test("the way to a recording is unchanged: approximate is not enough there", () => {
    expect(stepAfterAccess("approximate")).toBe("approximate");
    expect(firstStep(true, "approximate")).toBe("approximate");
  });
});
