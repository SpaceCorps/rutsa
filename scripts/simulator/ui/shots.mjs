// Takes the screenshots of Rutsa in the iOS Simulator: picks an iPhone on the newest iOS (the
// iPhone 17 Pro Max, the 6.9" display of the App Store, when it is there), boots it with a clean
// status bar, installs the Simulator build, puts the Simulator at the start of the synthetic route,
// and runs the steps of RutsaShots.swift in one `xcodebuild test` session. When the test says that
// a trip is recording, this script starts the route (`xcrun simctl location ... start`,
// scripts/simulator/route-lib.mjs). Taken over from the Simulator drive of obop's mileage-app
// (scripts/simulator/ui/drive.mjs).
//
//   vp run ios:build:simulator && vp run simulator:shots
//   vp run simulator:shots -- --out /tmp/shots --device "iPhone 17" --speed 30
//
// Options: --out DIR (where the screenshots and the log go; default <tmp>/rutsa-shots), --app PATH
// (default ios/build/Build/Products/Release-iphonesimulator/Rutsa.app), --device NAME (default
// iPhone 17 Pro Max, else the first iPhone of the newest iOS), --speed M/S (of the route, default 30).
//
// (From the repository root, on the Mac. A test script run by Node; it is not part of the app, its
// build, any image or the shipped toolchain. It runs no shell: every command gets an argument list.)
import { spawn, spawnSync } from "node:child_process";
import {
  copyFileSync,
  createWriteStream,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { START } from "../../emulator/route.mjs";
import { routeTime, startArgs } from "../route-lib.mjs";
import {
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

const args = process.argv.slice(2);
const option = (name, fallback) => {
  const at = args.indexOf(name);
  return at >= 0 ? args[at + 1] : fallback;
};

function fail(message, code = 1) {
  console.error(`shots.mjs: ${message}`);
  process.exit(code);
}

if (process.platform !== "darwin") fail("this runs on a Mac (the iOS Simulator needs macOS)");

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const appPath = option(
  "--app",
  join(repo, "ios", "build", "Build", "Products", "Release-iphonesimulator", "Rutsa.app"),
);
if (!existsSync(appPath)) fail(`${appPath} does not exist: run "vp run ios:build:simulator" first`);
const out = option("--out", join(tmpdir(), "rutsa-shots"));
const speed = Number(option("--speed", "30"));
const work = join(tmpdir(), "rutsa-shots-work");
mkdirSync(out, { recursive: true });
mkdirSync(work, { recursive: true });
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const swift = fileURLToPath(new URL("./RutsaShots.swift", import.meta.url));
const generator = fileURLToPath(new URL("./make-project.rb", import.meta.url));

/** Runs `xcrun` (or another program) and gives its output; stops the script when it fails, unless `may` says it may. */
function run(program, parts, may = false) {
  const result = spawnSync(program, parts, { encoding: "utf8" });
  if (result.error) fail(`could not start ${program}: ${result.error.message}`);
  if (result.status !== 0 && !may) {
    fail(`${program} ${parts.slice(0, 3).join(" ")} failed: ${result.stderr.trim()}`);
  }
  return result.stdout.trim();
}

const list = JSON.parse(run("xcrun", ["simctl", "list", "devices", "available", "--json"]));
const device = pickDevice(list, option("--device", PREFERRED_DEVICE));
if (!device) fail("no iPhone Simulator is installed (xcrun simctl list devices available)");
console.log(`device: ${device.name} (${device.runtime}) ${device.udid}`);

const bundleId = run("plutil", [
  "-extract",
  "CFBundleIdentifier",
  "raw",
  join(appPath, "Info.plist"),
]);
const executable = run("plutil", [
  "-extract",
  "CFBundleExecutable",
  "raw",
  join(appPath, "Info.plist"),
]);
console.log(`app: ${appPath} (${bundleId}, ${executable})`);
const startedAt = Date.now();

// A booted device answers "Unable to boot device in current state: Booted": that is fine.
run("xcrun", ["simctl", "boot", device.udid], true);
run("xcrun", ["simctl", "bootstatus", device.udid, "-b"]);
run("xcrun", statusBarArgs(device.udid));
run("xcrun", ["simctl", "ui", device.udid, "appearance", "dark"]);
// A fresh install: the notice and the explanation of the location come up as on a new phone.
run("xcrun", ["simctl", "uninstall", device.udid, bundleId], true);
run("xcrun", ["simctl", "install", device.udid, appPath]);

const { seconds } = routeTime(speed);
let env;
try {
  env = runnerEnv({
    ...process.env,
    RUTSA_APP_BUNDLE_ID: bundleId,
    RUTSA_SHOT_DIR: out,
    // The route, and a little time after it for the last fixes.
    RUTSA_ROUTE_SECONDS: String(Math.ceil(seconds) + 20),
  });
} catch (error) {
  fail(error instanceof Error ? error.message : String(error), 2);
}

const generated = spawnSync("ruby", [generator, join(work, "gen"), swift], { encoding: "utf8" });
if (generated.status !== 0) fail(`make-project.rb failed: ${generated.stderr}`);

let command;
try {
  command = testArgs({
    project: join(work, "gen", "RutsaShots.xcodeproj"),
    device: device.udid,
    derivedData: join(work, "dd"),
    resultBundle: join(work, `result-${stamp}.xcresult`),
    only: SHOT_STEPS,
  });
} catch (error) {
  fail(error instanceof Error ? error.message : String(error), 2);
}

const logPath = join(out, "shots.log");
const log = createWriteStream(logPath);
console.log(`log: ${logPath}`);
console.log(`screenshots: ${out}`);

const child = spawn("xcodebuild", command, { env, stdio: ["ignore", "pipe", "pipe"] });
let routeStarted = false;
let killTimer;
let verdict = null;
const clock = () => `${new Date().toISOString().slice(11, 19)}Z`;

function act(action) {
  if (action === "place") {
    const result = spawnSync(
      "xcrun",
      ["simctl", "location", device.udid, "set", `${START.lat},${START.lon}`],
      { encoding: "utf8" },
    );
    console.log(
      result.status === 0
        ? `${clock()} ${device.name} is at ${START.lat},${START.lon}`
        : `the position was not set: ${result.stderr}`,
    );
  } else if (action === "route" && !routeStarted) {
    routeStarted = true;
    const result = spawnSync("xcrun", startArgs({ device: device.udid, speed }), {
      encoding: "utf8",
    });
    console.log(
      result.status === 0
        ? `${clock()} route started, about ${Math.round(seconds)} s`
        : `the route did not start: ${result.stderr}`,
    );
  }
}

function onLine(line) {
  log.write(`${line}\n`);
  // The test's own lines and the verdicts, not every line of xcodebuild.
  if (
    /^(SHOT|SYSTEM ALERT|  ALERT BUTTON|LOCATION-PROMPT|RECORDING-SHOWN|AT-START|APP-STATE|PDF-PREVIEW|READOUT|ROUTE-DONE|TRIP-|NO-NOTICE|DUMP|  \d+ )/.test(
      line,
    ) ||
    /error:|\*\* TEST (SUCCEEDED|FAILED)|Test Case .* (passed|failed)/.test(line)
  ) {
    console.log(line);
  }
  const action = hostAction(line);
  if (action) act(action);
  const result = sessionVerdict(line);
  if (result) {
    verdict = result;
    // After the result `xcodebuild` has been seen to hang for minutes: it is stopped.
    killTimer ??= setTimeout(() => child.kill("SIGTERM"), 90_000);
  }
}
for (const stream of [child.stdout, child.stderr]) {
  createInterface({ input: stream }).on("line", onLine);
}
/**
 * What tells why the app ended, kept next to the screenshots: the crash reports of the app written
 * since this run started (the Simulator writes them to the Mac's DiagnosticReports) and the log of
 * its process in the Simulator (a fatal JavaScript error of a Release build is logged there).
 */
function keepDiagnostics() {
  const reports = join(homedir(), "Library", "Logs", "DiagnosticReports");
  let names = [];
  try {
    names = readdirSync(reports);
  } catch {
    // No folder: no report.
  }
  for (const name of names) {
    const from = join(reports, name);
    if (isCrashReport(name, executable) && statSync(from).mtimeMs >= startedAt) {
      copyFileSync(from, join(out, name));
      console.log(`crash report kept: ${name}`);
    }
  }
  const appLog = spawnSync("xcrun", appLogArgs(device.udid, executable, minutesSince(startedAt)), {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  writeFileSync(join(out, "app.log"), `${appLog.stdout ?? ""}${appLog.stderr ?? ""}`);
  console.log(`log of the app kept: app.log (${(appLog.stdout ?? "").split("\n").length} lines)`);
}

child.on("exit", (code, signal) => {
  clearTimeout(killTimer);
  log.end();
  spawnSync("xcrun", ["simctl", "location", device.udid, "clear"]);
  keepDiagnostics();
  console.log(
    `xcodebuild ended: ${signal ?? `exit ${code}`}; the session ${verdict ?? "gave no result"}`,
  );
  // The verdict of the session decides, also when `xcodebuild` had to be stopped after it.
  process.exit(verdict === "passed" ? 0 : verdict === "failed" ? 1 : (code ?? 1));
});
