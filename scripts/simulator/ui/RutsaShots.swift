// Takes the screenshots of Rutsa in the iOS Simulator the way a person goes through the app on a
// fresh install: the notice of what leaves the phone, the map, Start with the explanation and the
// system location prompt, a trip recorded along the synthetic route, Stop, History, the trip and
// its PDF, a place picked on the map, a From and To marked there, Profile. It is a UI-testing
// bundle (XCUITest) built by scripts/simulator/ui/make-project.rb and run by
// scripts/simulator/ui/shots.mjs, one test method for each step, because the position and the
// route are fed to the Simulator from outside (`xcrun simctl location`) between the steps and a
// test process inside the Simulator cannot do that. Taken over from the Simulator drive of obop's
// mileage-app (scripts/simulator/ui/MileageDrive.swift).
//
// It reads, from the environment of `xcodebuild` (variables with the prefix TEST_RUNNER_):
//   RUTSA_APP_BUNDLE_ID     bundle id of the installed app
//   RUTSA_SHOT_DIR          a directory for the screenshots (PNG)
//   RUTSA_ROUTE_SECONDS     optional: how long the route takes (default 160)
//
// A test tool for the Mac; it is not part of the app, its build or any image.
import XCTest

final class RutsaShots: XCTestCase {
  let env = ProcessInfo.processInfo.environment
  var bundleId: String { env["RUTSA_APP_BUNDLE_ID"] ?? "org.obop.rutsa" }
  lazy var app = XCUIApplication(bundleIdentifier: bundleId)
  let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")

  /// Set when a step failed with the app no longer running: the steps after it would only wait.
  static var appEnded = false

  override func setUpWithError() throws {
    continueAfterFailure = false
    if RutsaShots.appEnded { throw XCTSkip("the app ended in an earlier step") }
  }

  // MARK: helpers

  func shot(_ name: String) {
    let png = XCUIScreen.main.screenshot().pngRepresentation
    if let dir = env["RUTSA_SHOT_DIR"] {
      try? png.write(to: URL(fileURLWithPath: dir).appendingPathComponent("\(name).png"))
    }
    print("SHOT: \(name)")
  }

  /// An element by its testID (`accessibilityIdentifier` on iOS), of any kind: a React Native view
  /// is not always the kind of element its look suggests.
  func el(_ id: String) -> XCUIElement {
    app.descendants(matching: .any).matching(identifier: id).firstMatch
  }

  /// The labels on screen, for the log when a step fails.
  func dump(_ why: String) {
    print("DUMP \(why)")
    for query in [app.staticTexts, app.buttons, app.otherElements] {
      for i in 0..<min(query.count, 60) {
        let e = query.element(boundBy: i)
        if e.exists && !(e.identifier.isEmpty && e.label.isEmpty) {
          print("  \(e.elementType.rawValue) \(e.identifier) / \(e.label)")
        }
      }
    }
    if springboard.alerts.firstMatch.exists {
      print("  SYSTEM ALERT: \(springboard.alerts.firstMatch.label)")
    }
  }

  func waitFor(_ element: XCUIElement, _ seconds: TimeInterval, _ what: String) {
    if !element.waitForExistence(timeout: seconds) {
      shot("failed-\(what.replacingOccurrences(of: " ", with: "-"))")
      print("APP-STATE: \(app.state.rawValue)")
      if app.state == .notRunning {
        RutsaShots.appEnded = true
        XCTFail("the app is not running (waiting for \(what))")
        return
      }
      dump("waiting for \(what)")
      XCTFail("did not find \(what) within \(Int(seconds)) s")
    }
  }

  /// Taps the "While Using" button of a system location prompt, if one is up.
  @discardableResult
  func answerLocationPrompt(timeout: TimeInterval, shotName: String) -> Bool {
    let alert = springboard.alerts.firstMatch
    guard alert.waitForExistence(timeout: timeout) else { return false }
    print("SYSTEM ALERT: \(alert.label)")
    for b in alert.buttons.allElementsBoundByIndex { print("  ALERT BUTTON: \(b.label)") }
    shot(shotName)
    let allow = alert.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'While Using'"))
      .firstMatch
    if allow.exists {
      allow.tap()
      return true
    }
    return false
  }

  /// A long press on a point of the screen, as a fraction of its width and height.
  func longPress(_ dx: CGFloat, _ dy: CGFloat) {
    app.windows.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: dx, dy: dy))
      .press(forDuration: 1.2)
  }

  func readout(_ id: String) -> String {
    let e = el(id)
    return e.exists ? e.label : "(not shown)"
  }

  // MARK: steps

  /// A fresh install: the notice of what leaves the phone, then the map. The host puts the
  /// Simulator at the start of the route first, so the map has a position to show.
  func test01_Notice() {
    print("AT-START")
    sleep(3)
    app.launch()
    let notice = el("notice-continue")
    if notice.waitForExistence(timeout: 60) {
      sleep(1)
      shot("01-notice")
      notice.tap()
    } else {
      print("NO-NOTICE (not a fresh install?)")
    }
    waitFor(el("tab-map"), 30, "the tabs")
    sleep(4)
    shot("02-map")
  }

  /// Start: the explanation, the system's location prompt, the guide, then the recording.
  func test02_Start() {
    app.activate()
    let start = el("start")
    waitFor(start, 20, "Start")
    start.tap()
    let cont = el("disclosure-continue")
    if cont.waitForExistence(timeout: 15) {
      sleep(1)
      shot("03-disclosure")
      cont.tap()
    }
    if answerLocationPrompt(timeout: 15, shotName: "04-location-prompt") {
      print("LOCATION-PROMPT-ANSWERED")
    }
    let guide = el("guide-start")
    if guide.waitForExistence(timeout: 15) {
      sleep(1)
      shot("05-guide")
      guide.tap()
    }
    waitFor(el("stop"), 30, "the recording")
    print("RECORDING-SHOWN")
  }

  /// The route runs: a screenshot on the way, then one when it is over. The Simulator moves more
  /// slowly than the speed it is given, so the end is when the km have not grown for 30 s, not a
  /// time worked out from the speed.
  func test03_Recording() {
    app.activate()
    waitFor(el("stop"), 20, "the recording")
    let total = Int(env["RUTSA_ROUTE_SECONDS"] ?? "") ?? 160
    sleep(UInt32(max(total / 3, 20)))
    print("READOUT: km=\(readout("current-km")) elapsed=\(readout("elapsed"))")
    shot("06-recording")
    var last = readout("current-km")
    var quiet = 0
    for _ in 1...60 {  // up to ten minutes
      sleep(10)
      let now = readout("current-km")
      print("READOUT: km=\(now) elapsed=\(readout("elapsed"))")
      quiet = now == last ? quiet + 1 : 0
      last = now
      if quiet >= 3 { break }
    }
    print("ROUTE-DONE: km=\(readout("current-km")) elapsed=\(readout("elapsed"))")
    shot("07-route-done")
  }

  /// Stop asks first, in a dialog of the system; the trip then ends.
  func test04_Stop() {
    app.activate()
    let stop = el("stop")
    waitFor(stop, 20, "the recording")
    stop.tap()
    let confirm = app.alerts.firstMatch.buttons["Stop"]
    waitFor(confirm, 10, "the Stop confirmation")
    shot("08-stop-confirm")
    confirm.tap()
    waitFor(el("start"), 60, "Start after the stop")
    sleep(3)
    shot("09-stopped")
    print("TRIP-ENDED")
  }

  /// History with the trip just recorded.
  func test05_History() {
    app.activate()
    el("tab-history").tap()
    let row = app.descendants(matching: .any)
      .matching(NSPredicate(format: "identifier MATCHES 'trip-[0-9a-fA-F-]{36}'")).firstMatch
    waitFor(row, 20, "a trip in History")
    sleep(1)
    shot("10-history")
  }

  /// The trip: its screen, its lower part, and its PDF.
  func test06_Trip() {
    app.activate()
    let row = app.descendants(matching: .any)
      .matching(NSPredicate(format: "identifier MATCHES 'trip-[0-9a-fA-F-]{36}'")).firstMatch
    waitFor(row, 20, "a trip in History")
    row.tap()
    waitFor(el("trip-date"), 20, "the trip")
    sleep(4)
    shot("11-trip")
    app.swipeUp()
    sleep(1)
    shot("12-trip-lower")
    let more = el("trip-more")
    waitFor(more, 10, "the menu button of the trip")
    more.tap()
    let export = el("trip-export")
    waitFor(export, 10, "Export PDF")
    shot("13-trip-menu")
    export.tap()
    waitFor(el("export-preview"), 60, "the PDF")
    // The page is drawn by a web view, in a process of its own, a moment after the view is there:
    // its text says that it is drawn. A preview that stays empty is shot and said, and the steps
    // go on.
    let page = app.webViews.descendants(matching: .any)
      .matching(NSPredicate(format: "label CONTAINS[c] 'Trip report'")).firstMatch
    if page.waitForExistence(timeout: 20) {
      print("PDF-PREVIEW-SHOWN")
    } else {
      print("PDF-PREVIEW-EMPTY")
      dump("the page of the PDF")
    }
    sleep(2)
    shot("14-pdf")
    let close = el("export-close")
    if close.exists { close.tap() }
    let back = el("trip-back")
    if back.waitForExistence(timeout: 10) { back.tap() }
  }

  /// A place picked on the map with its buttons, then a From and a To marked there.
  func test07_Pin() {
    app.activate()
    el("tab-map").tap()
    waitFor(el("locate"), 20, "the map")
    sleep(3)
    longPress(0.5, 0.42)
    let from = el("pick-from")
    waitFor(from, 15, "the buttons of a picked place")
    sleep(2)
    shot("15-pin")
    from.tap()
    sleep(1)
    longPress(0.32, 0.62)
    let to = el("pick-to")
    waitFor(to, 15, "the buttons of the second place")
    to.tap()
    waitFor(el("plan-bar"), 15, "the plan of a route")
    sleep(3)
    shot("16-plan")
    let clear = el("plan-clear")
    if clear.exists { clear.tap() }
  }

  /// Profile with Today and This month.
  func test08_Profile() {
    app.activate()
    el("tab-profile").tap()
    waitFor(el("statistics"), 20, "Profile")
    sleep(1)
    shot("17-profile")
  }
}
