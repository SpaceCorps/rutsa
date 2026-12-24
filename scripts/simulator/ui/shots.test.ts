import { describe, expect, test } from "vite-plus/test";
import {
  MARKERS,
  PREFERRED_DEVICE,
  appLogArgs,
  isCrashReport,
  minutesSince,
  SHOT_STEPS,
  hostAction,
  pickDevice,
  runnerEnv,
  sessionVerdict,
  statusBarArgs,
  testArgs,
} from "./shots-lib.mjs";

const UDID = "B7B0C077-9759-4B59-9F9F-22D8C9800B2E";
const OTHER = "0A1B2C3D-4E5F-6A7B-8C9D-0E1F2A3B4C5D";
const OLD = "11111111-2222-3333-4444-555555555555";
const base = {
  project: "/b/shots/gen/RutsaShots.xcodeproj",
  device: UDID,
  derivedData: "/b/shots/dd",
  resultBundle: "/b/shots/r.xcresult",
  only: SHOT_STEPS,
};

describe("the Simulator of the screenshots", () => {
  const list = {
    devices: {
      "com.apple.CoreSimulator.SimRuntime.iOS-18-6": [{ udid: OLD, name: PREFERRED_DEVICE }],
      "com.apple.CoreSimulator.SimRuntime.iOS-26-5": [
        { udid: OTHER, name: "iPhone 17" },
        { udid: UDID, name: PREFERRED_DEVICE },
        { udid: OLD, name: "iPad Pro 13-inch (M5)" },
      ],
      "com.apple.CoreSimulator.SimRuntime.watchOS-26-0": [{ udid: OLD, name: "Apple Watch" }],
    },
  };

  test("is the preferred iPhone on the newest iOS", () => {
    expect(pickDevice(list)).toEqual({
      udid: UDID,
      name: PREFERRED_DEVICE,
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-26-5",
    });
  });

  test("is the first iPhone of the newest iOS when the preferred one is not there", () => {
    expect(pickDevice(list, "iPhone 99")?.udid).toBe(OTHER);
  });

  test("orders the runtimes by version, not as text", () => {
    const versions = {
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-26-10": [{ udid: UDID, name: "iPhone 17" }],
        "com.apple.CoreSimulator.SimRuntime.iOS-26-9": [{ udid: OTHER, name: "iPhone 17" }],
      },
    };
    expect(pickDevice(versions)?.udid).toBe(UDID);
  });

  test("skips a device that is not available, and gives null without an iPhone", () => {
    const off = {
      devices: {
        "com.apple.CoreSimulator.SimRuntime.iOS-26-5": [
          { udid: UDID, name: PREFERRED_DEVICE, isAvailable: false },
        ],
      },
    };
    expect(pickDevice(off)).toBeNull();
    expect(pickDevice({ devices: {} })).toBeNull();
  });
});

describe("the status bar of the screenshots", () => {
  test("shows 9:41 and a charged battery on the device", () => {
    const args = statusBarArgs(UDID);
    expect(args.slice(0, 4)).toEqual(["simctl", "status_bar", UDID, "override"]);
    expect(args[args.indexOf("--time") + 1]).toBe("9:41");
    expect(args[args.indexOf("--batteryLevel") + 1]).toBe("100");
  });

  test("needs a UDID", () => {
    expect(() => statusBarArgs("booted; rm -rf /")).toThrow(/UDID/);
  });
});

describe("the xcodebuild command of the screenshots", () => {
  test("runs every step in one session on the device", () => {
    const args = testArgs(base);
    expect(args[0]).toBe("test");
    expect(args).toContain(`id=${UDID}`);
    const only = args.filter((a) => a.startsWith("-only-testing:"));
    expect(only).toEqual(SHOT_STEPS.map((m) => `-only-testing:RutsaShots/RutsaShots/${m}`));
    // XCTest runs the methods of a class in the order of their names, so the names must sort as
    // the steps run.
    expect([...SHOT_STEPS].sort()).toEqual(SHOT_STEPS);
    expect(args).toContain("CODE_SIGNING_ALLOWED=NO");
  });

  test("refuses a device, a scheme or a method that is not a plain name", () => {
    expect(() => testArgs({ ...base, device: "booted" })).toThrow(/UDID/);
    expect(() => testArgs({ ...base, scheme: "a b" })).toThrow(/scheme/);
    expect(() => testArgs({ ...base, only: [] })).toThrow(/at least one/);
    expect(() => testArgs({ ...base, only: ["test01; ls"] })).toThrow(/test method/);
  });
});

describe("the environment of the test runner", () => {
  test("passes the bundle id and the folder with the prefix xcodebuild strips", () => {
    const env = runnerEnv({
      PATH: "/bin",
      RUTSA_APP_BUNDLE_ID: "org.obop.rutsa",
      RUTSA_SHOT_DIR: "/s",
    });
    expect(env.TEST_RUNNER_RUTSA_APP_BUNDLE_ID).toBe("org.obop.rutsa");
    expect(env.TEST_RUNNER_RUTSA_SHOT_DIR).toBe("/s");
    expect(env.PATH).toBe("/bin");
    expect("TEST_RUNNER_RUTSA_ROUTE_SECONDS" in env).toBe(false);
  });

  test("passes the time of the route when it is set", () => {
    const env = runnerEnv({
      RUTSA_APP_BUNDLE_ID: "x",
      RUTSA_SHOT_DIR: "/s",
      RUTSA_ROUTE_SECONDS: "160",
    });
    expect(env.TEST_RUNNER_RUTSA_ROUTE_SECONDS).toBe("160");
  });

  test("needs both", () => {
    expect(() => runnerEnv({ RUTSA_SHOT_DIR: "/s" })).toThrow(/RUTSA_APP_BUNDLE_ID/);
    expect(() => runnerEnv({ RUTSA_APP_BUNDLE_ID: "x" })).toThrow(/RUTSA_SHOT_DIR/);
  });
});

describe("the lines the host acts on", () => {
  test("places the Simulator, then starts the route, on whole lines only", () => {
    expect(hostAction(MARKERS.place)).toBe("place");
    expect(hostAction(`  ${MARKERS.route}  `)).toBe("route");
    expect(hostAction(`print("${MARKERS.route}")`)).toBeNull();
    expect(hostAction("Test Case started")).toBeNull();
  });

  test("reads the verdict of the session", () => {
    expect(sessionVerdict("Test Suite 'Selected tests' passed at 2026-12-24 10:00:00.000.")).toBe(
      "passed",
    );
    expect(sessionVerdict("Test Suite 'Selected tests' failed at 2026-12-24 10:00:00.000.")).toBe(
      "failed",
    );
    expect(sessionVerdict("Test Suite 'RutsaShots' passed at 2026-12-24")).toBeNull();
  });
});

describe("what tells why the app ended", () => {
  test("is the log of its process for the last minutes", () => {
    const args = appLogArgs(UDID, "Rutsa", 20);
    expect(args.slice(0, 5)).toEqual(["simctl", "spawn", UDID, "log", "show"]);
    expect(args[args.indexOf("--last") + 1]).toBe("20m");
    expect(args[args.indexOf("--predicate") + 1]).toBe(
      '(process == "Rutsa" OR eventMessage CONTAINS "Rutsa") AND NOT subsystem BEGINSWITH "com.apple.dt.xctest" AND NOT category == "EventDispatch"',
    );
  });

  test("refuses a name that could change the predicate, or a wrong time", () => {
    expect(() => appLogArgs(UDID, 'Rutsa" OR 1', 20)).toThrow(/executable/);
    expect(() => appLogArgs("booted", "Rutsa", 20)).toThrow(/UDID/);
    expect(() => appLogArgs(UDID, "Rutsa", 0)).toThrow(/minutes/);
  });

  test("keeps the crash reports of the app only", () => {
    expect(isCrashReport("Rutsa-2026-12-24-164812.ips", "Rutsa")).toBe(true);
    expect(isCrashReport("Rutsa-2026-12-24-164812.crash", "Rutsa")).toBe(true);
    expect(isCrashReport("RutsaShots-Runner-2026-12-24.ips", "Rutsa")).toBe(false);
    expect(isCrashReport("Rutsa-2026-12-24.diag", "Rutsa")).toBe(false);
  });

  test("counts the minutes since the start, rounded up", () => {
    expect(minutesSince(0, 1)).toBe(1);
    expect(minutesSince(0, 61_000)).toBe(2);
    expect(minutesSince(0, 0)).toBe(1);
  });
});
