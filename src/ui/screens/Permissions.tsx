import { Banner, Button, Text, useWords } from "@obop/ui-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { DISCLOSURE_ACCEPTED, GUIDE_SHOWN } from "../../core/settings.ts";
import { t } from "../../i18n/index.ts";
import { Screen } from "../components/Screen.tsx";
import { CannotRecord, ensureRecording, resumeTrip, startTrip } from "../../native/actions.ts";
import {
  locationAccess,
  locationReadiness,
  notificationsAllowed,
  openLocationSettings,
  openSettings,
  requestLocation,
} from "../../native/permissions.ts";
import { notificationsAtStart } from "../../native/start.ts";
import { getSettings, getStore } from "../../native/store.ts";
import { onReturnFromAway } from "../system/foreground.ts";
import { tOs } from "../system/os-text.ts";
import {
  firstStep,
  locateAfterAccess,
  locateFirstStep,
  locateOnReturn,
  stepAfterAccess,
  stepAfterRefusal,
  stepOnReturn,
  waitsForFix,
  type LocateStep,
  type LocationAccess,
  type Step,
} from "../../core/permission-flow.ts";
import type { Nav, Route } from "../view/router.ts";
import { ScreenHeader } from "../components/ScreenHeader.tsx";
import { HEADER_BUTTON } from "../look.ts";

type Next = Extract<Route, { name: "permissions" }>["next"];

/**
 * What the driver was doing when the way led here: a new trip, the paused one going on, or the
 * recording of the open trip started again. A phone that still cannot record throws `CannotRecord`
 * in each case, and the screen shows what stands in the way.
 */
async function carryOut(next: Next): Promise<void> {
  switch (next) {
    case "start":
      await startTrip();
      return;
    case "resume": {
      const active = await (await getStore()).activeTrip();
      if (active?.state === "paused") await resumeTrip(active.id);
      return;
    }
    case "restart": {
      const ensured = await ensureRecording({ force: true });
      if (ensured.kind === "blocked") throw new CannotRecord(ensured.reason);
      return;
    }
    case "locate":
      // Nothing to start: the map shows the position once location is allowed (G2b).
      return;
  }
}

/** Whether location is switched on for the whole phone (Android reads a permission granted with it off). */
async function servicesOn(): Promise<boolean> {
  return (await locationReadiness().catch(() => "ready" as const)) !== "services_off";
}

/**
 * The way to a recording (BR-20, BR-36, US-18): the explanation in plain words before the system
 * dialog (what is recorded, when, and that Rutsa sends the route nowhere); then the permission
 * (precise, not approximate) and the notification of Android 13; then, the first time, the note
 * about keeping the app running. A driver who has done all of it goes straight to the trip.
 * Whatever stops it is shown with a way on (Open settings) and the round back button of the
 * header, which goes back to where the driver was; coming back from the settings checks again
 * and goes on by itself (US-18 AC5).
 *
 * After `Permissions` of `mileage-app` (`src/ui/screens/Permissions.tsx`).
 */
export function Permissions({ nav, next }: { nav: Nav; next: Next }) {
  const words = useWords();
  const [step, setStep] = useState<Step>("check");
  const [notificationsOff, setNotificationsOff] = useState(false);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState(false);
  // A system dialog of the app is open: on Android it sends the app to the background, and that is
  // not a trip to the settings (`onReturnFromAway`).
  const asking = useRef(false);
  const current = useRef<Step>("check");
  useEffect(() => {
    current.current = step;
  }, [step]);
  // Whether the note on keeping the app running was shown once: kept when it shows, so a Start
  // after location was allowed on the way to the map still shows it first (issue #13).
  const guideSeen = useRef(true);
  useEffect(() => {
    if (step !== "guide" || next === "locate") return;
    guideSeen.current = true;
    void getSettings()
      .then((settings) => settings.set(GUIDE_SHOWN, new Date().toISOString()))
      .catch(() => undefined);
  }, [step, next]);

  /** Asks the system, with the return of its dialog not taken for a return from the settings. */
  const ask = useCallback(async <T,>(question: () => Promise<T>): Promise<T> => {
    asking.current = true;
    try {
      return await question();
    } finally {
      asking.current = false;
    }
  }, []);

  /** Whether the notification of a recording can be shown (`notificationsAtStart`). */
  const notifications = useCallback(
    (byTap: boolean): Promise<boolean> => notificationsAtStart(byTap, ask),
    [ask],
  );

  /** On the way to the position: an end goes back to the map, any other step is shown. */
  const locateTo = useCallback(
    (next: LocateStep) => {
      if (next === "done") nav.back();
      else setStep(next);
    },
    [nav],
  );

  /** Starts the trip; `byTap` is false for the start that goes on by itself after the settings. */
  const begin = useCallback(
    async (byTap: boolean) => {
      setStarting(true);
      setFailed(false);
      try {
        setNotificationsOff(!(await notifications(byTap).catch(() => true)));
        await carryOut(next);
        // The recording is on the home screen (D4).
        nav.home();
      } catch (e) {
        setStarting(false);
        if (e instanceof CannotRecord) {
          const access = await locationAccess().catch((): LocationAccess => "blocked");
          setStep(stepAfterRefusal(e.reason, access));
          return;
        }
        // The reason is shown on the screen with the Start button, not on a loading screen.
        setFailed(true);
        setStep("guide");
      }
    },
    [notifications, nav, next],
  );

  // The first step: the explanation until it was read, else straight on or what stands in the way.
  useEffect(() => {
    let alive = true;
    (async () => {
      const settings = await getSettings();
      const accepted = (await settings.get(DISCLOSURE_ACCEPTED)) !== null;
      guideSeen.current = (await settings.get(GUIDE_SHOWN)) !== null;
      const access = await locationAccess();
      if (next === "locate") {
        const on = await servicesOn();
        if (alive) locateTo(locateFirstStep(accepted, access, on));
        return;
      }
      if (!alive) return;
      const first = firstStep(accepted, access, guideSeen.current);
      // The driver pressed Start to come here.
      if (first === "begin") void begin(true);
      else setStep(first);
    })().catch(() => alive && setStep("disclosure"));
    return () => {
      alive = false;
    };
    // Once, when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Back from the settings: check again, and go on by itself when location is allowed now.
  useEffect(
    () =>
      onReturnFromAway(
        AppState,
        () => asking.current,
        () => {
          // Back from the settings of the notifications (the note on the guide): read them again,
          // without a dialog, so the note goes once they are on.
          notificationsAllowed().then(
            (allowed) => setNotificationsOff(!allowed),
            () => undefined,
          );
          if (!waitsForFix(current.current)) return;
          if (next === "locate") {
            Promise.all([locationAccess(), servicesOn()]).then(
              ([access, on]) => locateTo(locateOnReturn(access, on)),
              () => undefined,
            );
            return;
          }
          locationAccess().then(
            (access) => {
              const after = stepOnReturn(access, guideSeen.current);
              // No dialog here: the driver went to the settings for the location.
              if (after === "begin") void begin(false);
              else setStep(after);
            },
            () => undefined,
          );
        },
      ),
    [begin, next, locateTo],
  );

  /** After the system dialog: the step of the way the driver is on. */
  const afterDialog = async (access: LocationAccess) => {
    if (next === "locate") {
      // No note about the notifications: they are for a recording.
      locateTo(locateAfterAccess(access, await servicesOn()));
      return;
    }
    setStep(stepAfterAccess(access));
    if (access === "granted") setNotificationsOff(!(await notifications(true)));
  };

  const accept = async () => {
    await (await getSettings()).set(DISCLOSURE_ACCEPTED, new Date().toISOString());
    await afterDialog(await ask(requestLocation));
  };

  const askAgain = async () => {
    await afterDialog(await ask(requestLocation));
  };

  // Back to where the driver was: the round button at the left of the header.
  const header = (title: string) => (
    <ScreenHeader
      title={title}
      left={{ icon: "back", label: words.back, onPress: nav.back, testID: "permissions-back" }}
    />
  );

  if (step === "check") {
    return (
      <Screen
        floatingHeaderHeight={HEADER_BUTTON}
        title={t("disclosure.title")}
        titleSlot={header(t("disclosure.title"))}
        scroll={false}
      >
        <Text tone="muted">{t("common.loading")}</Text>
      </Screen>
    );
  }

  if (step === "disclosure") {
    return (
      <Screen
        floatingHeaderHeight={HEADER_BUTTON}
        title={t("disclosure.title")}
        titleSlot={header(t("disclosure.title"))}
        footerBare
        footer={
          <>
            <Button
              label={t("disclosure.continue")}
              onPress={() => void accept().catch(() => setStep("disclosure"))}
              testID="disclosure-continue"
            />
            <Button label={t("disclosure.decline")} variant="ghost" onPress={nav.back} />
          </>
        }
      >
        <Text>{tOs("disclosure.body")}</Text>
      </Screen>
    );
  }

  // On the way to the position the steps say what comes back: the map, not a trip.
  const locating = next === "locate";

  if (step === "denied") {
    const deniedTitle = t(locating ? "permission.denied.title.locate" : "permission.denied.title");
    return (
      <Screen
        floatingHeaderHeight={HEADER_BUTTON}
        title={deniedTitle}
        titleSlot={header(deniedTitle)}
        footerBare
        footer={
          <>
            <Button
              label={t("disclosure.continue")}
              onPress={() => void askAgain()}
              testID="denied-continue"
            />
          </>
        }
      >
        <Banner
          tone="warning"
          title={deniedTitle}
          message={t(locating ? "permission.denied.message.locate" : "permission.denied.message")}
        />
      </Screen>
    );
  }

  if (step === "blocked" || step === "approximate" || step === "services") {
    const services = step === "services";
    const title =
      step === "blocked"
        ? t("permission.blocked.title")
        : step === "approximate"
          ? t("permission.approximate.title")
          : t("permission.services.title");
    const message =
      step === "blocked"
        ? t(locating ? "permission.blocked.message.locate" : "permission.blocked.message")
        : step === "approximate"
          ? t("permission.approximate.message")
          : tOs(locating ? "permission.services.message.locate" : "permission.services.message");
    return (
      <Screen
        floatingHeaderHeight={HEADER_BUTTON}
        title={title}
        titleSlot={header(title)}
        footerBare
        footer={
          <>
            <Button
              label={t("permission.settings")}
              busy={starting}
              onPress={() => void (services ? openLocationSettings() : openSettings())}
              testID={`${step}-settings`}
            />
          </>
        }
      >
        <Banner tone="warning" title={title} message={message} testID={`${step}-message`} />
      </Screen>
    );
  }

  return (
    <Screen
      floatingHeaderHeight={HEADER_BUTTON}
      title={t("guide.title")}
      titleSlot={header(t("guide.title"))}
      footerBare
      footer={
        <>
          <Button
            label={t("guide.start")}
            onPress={() => void begin(true)}
            busy={starting}
            testID="guide-start"
          />
        </>
      }
    >
      <Text>{tOs("guide.body")}</Text>
      {notificationsOff ? (
        <Banner
          tone="warning"
          title={t("permission.notifications.title")}
          message={t("permission.notifications.message")}
          action={{ label: t("permission.settings"), onPress: () => void openSettings() }}
          testID="notifications-off"
        />
      ) : null}
      {failed ? (
        <Banner tone="danger" title={t("recording.error.start")} testID="start-failed" />
      ) : null}
    </Screen>
  );
}
