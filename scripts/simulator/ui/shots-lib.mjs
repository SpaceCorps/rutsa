// The command lines and the line rules of the screenshot run in the iOS Simulator (`shots.mjs` runs
// them). Pure, so that `vp test` checks them on any machine (scripts/simulator/ui/shots.test.ts).
// Taken over from the Simulator drive of obop's mileage-app (scripts/simulator/ui/drive-lib.mjs).

/** The test methods of RutsaShots.swift, in the order they run in one session. */
export const SHOT_STEPS = [
  "test01_Notice",
  "test02_Start",
  "test03_Recording",
  "test04_Stop",
  "test05_History",
  "test06_Trip",
  "test07_Pin",
  "test08_Profile",
];

/** The iPhone the screenshots are taken on: the 6.9" display of the App Store (1320 x 2868). */
export const PREFERRED_DEVICE = "iPhone 17 Pro Max";

/** The lines of the test output that the host acts on (the whole line, so a log of the source does not match). */
export const MARKERS = {
  /** The app is about to start: the Simulator is put at the first waypoint of the route. */
  place: "AT-START",
  /** A trip is recording: the route starts. */
  route: "RECORDING-SHOWN",
};

const SAFE_NAME = /^[A-Za-z0-9_.-]+$/;
const UDID = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const TEST_METHOD = /^test[0-9A-Za-z_]+$/;
const IOS_RUNTIME = /^com\.apple\.CoreSimulator\.SimRuntime\.iOS-(\d+)-(\d+)(?:-(\d+))?$/;

/** The names the Swift file reads from its environment: these must be set... */
const RUNNER_VARIABLES = ["RUTSA_APP_BUNDLE_ID", "RUTSA_SHOT_DIR"];
/** ...and this one may be (how long the route takes, in seconds). */
const OPTIONAL_VARIABLES = ["RUTSA_ROUTE_SECONDS"];

/**
 * The Simulator to use, from `xcrun simctl list devices available --json`: on the newest iOS
 * runtime, the preferred iPhone if it is there, else the first iPhone of that runtime. Null when
 * no runtime has an iPhone.
 *
 * @param {{ devices: Record<string, { udid: string, name: string, isAvailable?: boolean }[]> }} list
 * @param {string} [preferred]
 * @returns {{ udid: string, name: string, runtime: string } | null}
 */
export function pickDevice(list, preferred = PREFERRED_DEVICE) {
  const runtimes = Object.keys(list.devices)
    .map((runtime) => ({ runtime, match: IOS_RUNTIME.exec(runtime) }))
    .filter(({ match }) => match !== null)
    .map(({ runtime, match }) => ({
      runtime,
      version: [Number(match?.[1]), Number(match?.[2]), Number(match?.[3] ?? 0)],
    }))
    .sort(
      (a, b) =>
        b.version[0] - a.version[0] || b.version[1] - a.version[1] || b.version[2] - a.version[2],
    );
  for (const { runtime } of runtimes) {
    const phones = (list.devices[runtime] ?? []).filter(
      (d) => d.isAvailable !== false && d.name.startsWith("iPhone") && UDID.test(d.udid),
    );
    const device = phones.find((d) => d.name === preferred) ?? phones[0];
    if (device) return { udid: device.udid, name: device.name, runtime };
  }
  return null;
}

/**
 * `xcrun` arguments that give the status bar of the screenshots: 9:41, full Wi-Fi and cellular
 * bars, a charged battery.
 *
 * @param {string} device
 * @returns {string[]}
 */
export function statusBarArgs(device) {
  if (!UDID.test(device)) {
    throw new Error(`device must be the UDID of a Simulator, got ${JSON.stringify(device)}`);
  }
  return [
    "simctl",
    "status_bar",
    device,
    "override",
    "--time",
    "9:41",
    "--dataNetwork",
    "wifi",
    "--wifiMode",
    "active",
    "--wifiBars",
    "3",
    "--cellularMode",
    "active",
    "--cellularBars",
    "4",
    "--batteryState",
    "charged",
    "--batteryLevel",
    "100",
  ];
}

/**
 * `xcodebuild test` arguments for the UI-testing bundle that make-project.rb writes. One session
 * runs every named method: the Simulator clears its simulated route when a test session ends or
 * another starts, so a route that is fed from outside has to span one session.
 *
 * @param {{ project: string, scheme?: string, device: string, derivedData: string, resultBundle: string, only: string[] }} options
 * @returns {string[]}
 */
export function testArgs(options) {
  const { project, device, derivedData, resultBundle, only } = options;
  const scheme = options.scheme ?? "RutsaShots";
  if (!UDID.test(device)) {
    throw new Error(`device must be the UDID of a Simulator, got ${JSON.stringify(device)}`);
  }
  if (!SAFE_NAME.test(scheme)) {
    throw new Error(
      `the scheme name ${JSON.stringify(scheme)} has characters other than letters, digits and _ . -`,
    );
  }
  if (only.length === 0) throw new Error("at least one test method is needed");
  for (const method of only) {
    if (!TEST_METHOD.test(method)) {
      throw new Error(`not a test method name: ${JSON.stringify(method)}`);
    }
  }
  return [
    "test",
    "-project",
    project,
    "-scheme",
    scheme,
    "-destination",
    `id=${device}`,
    "-derivedDataPath",
    derivedData,
    "-resultBundlePath",
    resultBundle,
    ...only.map((method) => `-only-testing:${scheme}/${scheme}/${method}`),
    "CODE_SIGNING_ALLOWED=NO",
  ];
}

/**
 * The environment for `xcodebuild`: the process environment plus the runner variables with the
 * prefix that `xcodebuild` strips (`TEST_RUNNER_`). The bundle id and the folder of the shots must
 * be there; the time of the route is passed on when it is.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {Record<string, string | undefined>}
 */
export function runnerEnv(env) {
  for (const required of RUNNER_VARIABLES) {
    if (!env[required]) throw new Error(`${required} is not set`);
  }
  const out = { ...env };
  for (const name of [...RUNNER_VARIABLES, ...OPTIONAL_VARIABLES]) {
    if (env[name] !== undefined) out[`TEST_RUNNER_${name}`] = env[name];
  }
  return out;
}

/**
 * `xcrun` arguments that print the log of the app's process in the Simulator for the last minutes,
 * with the lines of the system about it (why it was ended: a crash, a watchdog, a signal), but
 * not those of the test runner reading its screen or of the touches it sends.
 *
 * @param {string} device
 * @param {string} executable the CFBundleExecutable of the app
 * @param {number} minutes
 * @returns {string[]}
 */
export function appLogArgs(device, executable, minutes) {
  if (!UDID.test(device)) {
    throw new Error(`device must be the UDID of a Simulator, got ${JSON.stringify(device)}`);
  }
  if (!SAFE_NAME.test(executable)) {
    throw new Error(`not a plain executable name: ${JSON.stringify(executable)}`);
  }
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 240) {
    throw new Error(`minutes must be a whole number from 1 to 240, got ${minutes}`);
  }
  return [
    "simctl",
    "spawn",
    device,
    "log",
    "show",
    "--last",
    `${minutes}m`,
    "--style",
    "compact",
    "--predicate",
    `(process == "${executable}" OR eventMessage CONTAINS "${executable}") AND NOT subsystem BEGINSWITH "com.apple.dt.xctest" AND NOT category == "EventDispatch"`,
  ];
}

/** True for a crash report of the app: `<executable>-<date>.ips` (or the older `.crash`). */
export function isCrashReport(name, executable) {
  return name.startsWith(`${executable}-`) && (name.endsWith(".ips") || name.endsWith(".crash"));
}

/** Whole minutes since a time, rounded up, at least 1. */
export function minutesSince(start, now = Date.now()) {
  return Math.max(1, Math.ceil((now - start) / 60_000));
}

/**
 * What the host does for a line of the test output: put the Simulator at the start, start the
 * route, or nothing.
 *
 * @param {string} line
 * @returns {"place" | "route" | null}
 */
export function hostAction(line) {
  const text = line.trim();
  if (text === MARKERS.place) return "place";
  if (text === MARKERS.route) return "route";
  return null;
}

/**
 * The result of the session as `xcodebuild` prints it ("passed" or "failed"), or null for any other
 * line. After this line `xcodebuild` may hang for minutes, so the caller stops it.
 *
 * @param {string} line
 * @returns {"passed" | "failed" | null}
 */
export function sessionVerdict(line) {
  const match = /^Test Suite 'Selected tests' (passed|failed) at /.exec(line);
  return match ? /** @type {"passed" | "failed"} */ (match[1]) : null;
}
