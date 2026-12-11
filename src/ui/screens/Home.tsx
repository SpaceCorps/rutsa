import { Banner, Text, useInsets, useTheme, type BannerTone } from "@obop/ui-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, useWindowDimensions, View } from "react-native";
import { addressLine } from "../../core/geocode.ts";
import { PlaceNameInvalid, PlaceNameTaken, type Place } from "../../core/places.ts";
import { deletePlace, savePlace } from "../../native/actions.ts";
import { MapBubble } from "../components/MapBubble.tsx";
import { PickedCard } from "../components/PickedCard.tsx";
import { PlaceNamer } from "../components/PlaceNamer.tsx";
import { PlanBar } from "../components/PlanBar.tsx";
import { SearchBar, SearchPanel } from "../components/SearchPanel.tsx";
import { useAddress, useMapSearch } from "../hooks/geocode.ts";
import type { SearchRow } from "../view/search-view.ts";
import {
  NO_PLAN,
  pick,
  planBounds,
  planFeatures,
  planShown,
  planText,
  removeStop,
  startAway,
  stopTitle,
  type Plan,
  type PlanEnd,
  type PlanWords,
  type StopRef,
} from "../view/map-plan.ts";
import { usePlaces } from "../hooks/places.ts";
import { placeFeatures } from "../view/map-places.ts";
import type { Readiness } from "../../core/liveness.ts";
import { formatKm, phoneTimeZone, totals } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t, tp, type MessageKey } from "../../i18n/index.ts";
import { MapButton } from "../components/MapButton.tsx";
import { MapSheet, SHEET_FOLDED } from "../components/MapSheet.tsx";
import { RutsaMap, type MapCamera } from "../components/map/RutsaMap.tsx";
import { Screen } from "../components/Screen.tsx";
import { useActive, useNow } from "../hooks/phone.ts";
import { useWatchedPosition } from "../hooks/position.ts";
import { useLastPlace, useRoute, useTrips } from "../hooks/trips.ts";
import { GROUP_RADIUS, MAP_BUTTON } from "../look.ts";
import type { Blocked } from "../record/RecordPanel.tsx";
import { tOs } from "../system/os-text.ts";
import {
  followAfter,
  FOUND_ZOOM,
  GLIDE_MS,
  glideTo,
  lastRecordedTrip,
  LAST_PLACE_ZOOM,
  locateAction,
  openingView,
  positionSource,
  type Follow,
} from "../view/map-camera.ts";
import { lastPosition, routeEnds, routeLines, type LngLat } from "../view/map-route.ts";
import type { Warning } from "../view/recording-view.ts";
import type { Nav } from "../view/router.ts";
import { recentLine, recentTrips } from "../view/trips-list.ts";

/** The share of the screen an open sheet may take. */
const SHEET_SHARE = 0.55;

/**
 * The space kept round a marked route when the camera fits it (G4b), in dp, past the map's own
 * insets: the bar of the route over the top, room for its ends at the sides and the bottom.
 */
const PLAN_ROOM = { top: 80, right: 40, bottom: 40, left: 40 };

// Read once in this start of the app: the note comes back only with another replaced file.
let restoredNoteRead = false;

const BLOCKED_TEXT: Readonly<Record<Blocked, MessageKey>> = {
  services_off: "recording.blocked.services_off",
  no_permission: "recording.blocked.no_permission",
  approximate: "recording.blocked.approximate",
};

/** The words, the tone and the button of a warning (`warningOf`). */
function warningBanner(
  warning: Warning,
  actions: { restart: () => void; fix: () => void },
): { tone: BannerTone; title: string; action?: { label: string; onPress: () => void } } {
  const restart = { label: t("recording.restart"), onPress: actions.restart };
  switch (warning.kind) {
    case "action_failed":
      return { tone: "danger", title: t("error.generic") };
    case "restart_failed":
      return { tone: "danger", title: t("recording.restart.failed"), action: restart };
    case "blocked":
      return {
        tone: "danger",
        title: t(BLOCKED_TEXT[warning.reason]),
        action: { label: t("recording.blocked.action"), onPress: actions.fix },
      };
    case "stuck":
      // No button: the trip has Restart under the widget, and the app starts the updates again
      // by itself when it comes back to the front.
      return { tone: "danger", title: t("recording.stuck") };
    case "no_fix":
      return { tone: "danger", title: tOs("recording.nofix"), action: restart };
    case "quiet":
      // No button: standing still is normal, and the trip has Restart under the widget.
      return { tone: "warning", title: tp("recording.quiet", warning.minutes) };
    case "signal":
      return {
        tone: "warning",
        title: t(warning.note.kind === "weak" ? "recording.weak" : "recording.jumpy"),
      };
  }
}

/**
 * The first screen, the tab Map (D4; a map since G2, docs/spec.md 15.4): the map over the whole
 * screen, with the phone's position and the route of the trip that records, following the phone
 * until the driver moves it with a finger (Show my location follows again). Over its top the one
 * warning of a recording that matters most (`warningOf`, from `useRecordPanel`) with its way on;
 * over its bottom, above the switcher, the sheet with the km of today and of this month (they leave
 * the open trip out until it ends; they follow the phone's day) that opens to the trips of today
 * and yesterday. The trip being recorded and its buttons are in the switcher, the same on every tab
 * (`RecordPanel.tsx`).
 */
export function Home({
  store,
  nav,
  recoveredStaleFile,
  warning,
  restart,
  readiness,
  seen,
}: {
  store: TripRepository;
  nav: Nav;
  recoveredStaleFile: boolean;
  /** The warning of the recording, from `useRecordPanel`. */
  warning: Warning | null;
  /** Restart recording, from `useRecordPanel`. */
  restart: () => void;
  /** What the phone says about location (`usePhoneStatus`), `null` before its first answer. */
  readiness: Readiness | null;
  /** The tab is shown, with no screen over it: only then does the map ask for the position. */
  seen: boolean;
}) {
  const theme = useTheme();
  const insets = useInsets();
  const window = useWindowDimensions();
  const { trips, active } = useTrips(store);
  // For the day: Today, This month and Recent trips change with it, not by the second.
  const now = useNow(30_000);
  const inFront = useActive();
  const [restoredRead, setRestoredRead] = useState(restoredNoteRead);
  const zone = phoneTimeZone();
  const sum = totals(trips, now, zone);

  // The phone's position: the newest position of the trip that records, else the map's own
  // updates while it is seen and location is allowed (`positionSource`), else none.
  const recording = active?.state === "recording";
  const route = useRoute(store, active?.id ?? null, active?.state ?? null);
  const source = positionSource({ recording, readiness, seen, inFront });
  const watched = useWatchedPosition(source === "watch");
  const position = source === "trip" ? lastPosition(route) : source === "watch" ? watched : null;
  const lastPlace = useLastPlace(store, lastRecordedTrip(trips)?.id ?? null);

  // The saved places (G4): what a long press or a tap on one picked, and the name being typed.
  const places = usePlaces();
  const [picked, setPicked] = useState<
    // A pin of a long press, or of a search result with its name and address (G5).
    | { kind: "pin"; at: LngLat; found?: { name: string; address: string | null } }
    | { kind: "place"; place: Place }
    | { kind: "stop"; stop: StopRef }
    | null
  >(null);
  // The place being named, to be saved, with the name its field starts with.
  const [naming, setNaming] = useState<{ at: LngLat; initial: string } | null>(null);
  // From here and To here (G4b): the route marked for the next trip, kept while the app runs.
  const [plan, setPlan] = useState<Plan>(NO_PLAN);
  const planWords: PlanWords = {
    from: t("plan.from"),
    to: t("plan.to"),
    via: t("plan.via"),
    missing: "?",
    point: t("plan.point"),
    km: (metres) => formatKm(metres, LANGUAGE),
  };
  const [nameError, setNameError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const closePicked = () => {
    setPicked(null);
    setNaming(null);
    setNameError(null);
  };

  // A point picked as an end (G4b), named or not: the line is drawn as soon as both are there. A
  // search result or a pin's address gives it a name (G5).
  const pickEnd = (end: PlanEnd, at: LngLat, name?: string) => {
    setPlan(pick(plan, end, at, name));
    closePicked();
  };

  // The address of a pin of a long press, asked for at once (G5); a search result has its own.
  const pinAt = picked?.kind === "pin" && picked.found === undefined ? picked.at : null;
  const address = useAddress(pinAt === null ? null : { lat: pinAt[1], lon: pinAt[0] });
  const found =
    picked?.kind !== "pin"
      ? null
      : (picked.found ??
        (address.status === "done" && address.result !== null
          ? { name: address.result.name, address: address.result.address }
          : null));
  const pinSubtitle =
    picked?.kind !== "pin"
      ? null
      : picked.found !== undefined
        ? picked.found.address
        : address.status === "loading"
          ? t("place.address.loading")
          : found === null
            ? null
            : addressLine(found);

  const save = (name: string) => {
    if (naming === null) return;
    const { at } = naming;
    setSaving(true);
    setNameError(null);
    savePlace(name, at[1], at[0]).then(
      () => {
        setSaving(false);
        closePicked();
      },
      (e: unknown) => {
        setSaving(false);
        setNameError(
          e instanceof PlaceNameTaken
            ? t("place.name.taken", { name: e.taken })
            : e instanceof PlaceNameInvalid
              ? t(e.problem === "empty" ? "place.name.empty" : "place.name.long")
              : t("place.save.failed"),
        );
      },
    );
  };

  const confirmDelete = (place: Place) => {
    Alert.alert(t("place.delete.title"), t("place.delete.message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          closePicked();
          void deletePlace(place.id).catch(() => undefined);
        },
      },
    ]);
  };

  // On the map, at the place: the pin, with the name of a saved place over it. Its buttons are in
  // a card over the bottom of the map (`PickedCard`): MapLibre gives no tap to what it draws at a
  // place on Android.
  const annotation =
    picked === null || picked.kind === "stop"
      ? null
      : picked.kind === "pin"
        ? { id: "pin", at: picked.at, content: <MapBubble testID="pin" /> }
        : {
            id: `place-${picked.place.id}`,
            at: [picked.place.lon, picked.place.lat] as LngLat,
            content: <MapBubble title={picked.place.name} testID="place" />,
          };
  // From here and To here, on a dropped pin and on a saved place alike.
  const ends = (
    choose: (end: PlanEnd) => void,
  ): { label: string; onPress: () => void; testID: string }[] => [
    { label: t("place.from"), onPress: () => choose("from"), testID: "pick-from" },
    { label: t("place.to"), onPress: () => choose("to"), testID: "pick-to" },
  ];
  const pickedCard =
    picked === null || naming !== null ? null : picked.kind === "stop" ? (
      <PickedCard
        title={stopTitle(plan, picked.stop, places, planWords)}
        rows={[
          [
            {
              label: t("plan.remove"),
              onPress: () => {
                setPlan(removeStop(plan, picked.stop));
                closePicked();
              },
              testID: "stop-remove",
            },
          ],
        ]}
        testID="picked-stop"
      />
    ) : picked.kind === "pin" ? (
      <PickedCard
        title={picked.found?.name ?? t("place.pin")}
        subtitle={pinSubtitle}
        rows={[
          ends((end) => pickEnd(end, picked.at, found?.name)),
          [
            {
              label: t("place.save"),
              // A search result's name is offered; a pin is named by the driver.
              onPress: () => setNaming({ at: picked.at, initial: picked.found?.name ?? "" }),
              testID: "pin-save",
            },
          ],
        ]}
        testID="picked-pin"
      />
    ) : (
      <PickedCard
        title={picked.place.name}
        rows={[
          ends((end) => pickEnd(end, [picked.place.lon, picked.place.lat])),
          [
            {
              label: t("place.delete"),
              onPress: () => confirmDelete(picked.place),
              danger: true,
              testID: "place-delete",
            },
          ],
        ]}
        testID="picked-place"
      />
    );

  const camera = useRef<MapCamera>(null);

  // The search of the map (G5).
  const search = useMapSearch(places);
  const [follow, setFollowState] = useState<Follow>("follow");
  // The same, for the effect that follows the position: it reacts to a new position only, not to a
  // change of the way of following, so Show my location glides once (`glideTo`).
  const following = useRef<Follow>("follow");
  const setFollow = (next: Follow) => {
    following.current = next;
    setFollowState(next);
  };
  // How far the app has placed the camera itself: not yet, on the last place, or on the phone.
  const placed = useRef<"none" | "last" | "position">("none");
  // The camera is on the map: MapLibre drops a move asked before, so the effects below wait for it
  // and place the camera then (issue #8).
  const [mapReady, setMapReady] = useState(false);
  // Where the map opens: what is known at the first draw (`initialViewState` is read once).
  const [opening] = useState(() => openingView(position, lastPlace));

  // A trip that starts, or goes on after a pause: the map follows the car.
  const recordingId = recording ? (active?.id ?? null) : null;
  useEffect(() => {
    if (recordingId === null) return;
    following.current = "follow";
    setFollowState(followAfter({ type: "trip" }));
  }, [recordingId]);

  // While it follows, the map glides to each new position; the first time it also comes close.
  const lon = position?.[0];
  const lat = position?.[1];
  useEffect(() => {
    if (!mapReady || following.current !== "follow" || lon === undefined || lat === undefined)
      return;
    const first = placed.current !== "position";
    placed.current = "position";
    camera.current?.easeTo(glideTo([lon, lat], first));
  }, [lon, lat, mapReady]);

  // A marked route with both ends (G4b): the camera fits all of it, past the bar over the top, and
  // stops following the phone until Show my location.
  useEffect(() => {
    const bounds = planBounds(plan);
    if (bounds === null) return;
    following.current = "free";
    setFollowState("free");
    camera.current?.fitBounds([...bounds], { padding: PLAN_ROOM, duration: GLIDE_MS });
  }, [plan]);

  // Something picked on the map (a long press, a saved place, a point of the route): its card
  // opens, a name being typed for another pin is dropped (so Save cannot keep it at the old pin),
  // and the map stops following the phone, so the next position does not carry it off the screen
  // (issue #13). Show my location follows again.
  const pickOnMap = (next: NonNullable<typeof picked>) => {
    setNaming(null);
    setNameError(null);
    setPicked(next);
    following.current = "free";
    setFollowState("free");
  };

  // A row of the search picked: the map flies there and its card opens, as for a long press or a
  // tap on a place; it stops following the phone until Show my location.
  const pickRow = (row: SearchRow) => {
    search.close();
    setNaming(null);
    setNameError(null);
    const at: LngLat =
      row.kind === "place"
        ? [row.place.lon, row.place.lat]
        : [row.result.at.lon, row.result.at.lat];
    setPicked(
      row.kind === "place"
        ? { kind: "place", place: row.place }
        : { kind: "pin", at, found: { name: row.result.name, address: row.result.address } },
    );
    following.current = "free";
    setFollowState("free");
    camera.current?.easeTo({ center: [at[0], at[1]], zoom: FOUND_ZOOM, duration: GLIDE_MS });
  };

  // No position yet: the map shows the last place of the last trip instead of Stockholm.
  const lastLon = lastPlace?.[0];
  const lastLat = lastPlace?.[1];
  useEffect(() => {
    if (!mapReady || placed.current !== "none" || lastLon === undefined || lastLat === undefined)
      return;
    placed.current = "last";
    camera.current?.jumpTo({ center: [lastLon, lastLat], zoom: LAST_PLACE_ZOOM });
  }, [lastLon, lastLat, mapReady]);

  // Show my location: follow the phone, or first the way to allow location, which comes back here
  // (G2b); the map then follows the position as soon as it comes.
  const locate = () => {
    setFollow(followAfter({ type: "locate" }));
    if (locateAction(readiness) === "allow") {
      nav.push({ name: "permissions", next: "locate" });
      return;
    }
    if (position === null) return;
    placed.current = "position";
    camera.current?.easeTo(glideTo(position, true));
  };

  // The open trip began away from From: the bar says how far; recording does not wait (G4b).
  const away = active ? startAway(plan, routeEnds(route)?.start ?? null) : null;

  const shown =
    warning === null
      ? null
      : warningBanner(warning, {
          restart,
          fix: () => nav.push({ name: "permissions", next: "restart" }),
        });

  // What the map draws, made again only when it changes: a recording's route grows with each
  // position, and `Home` draws again for more than that (issue #8).
  const routeShown = useMemo(() => routeLines(route), [route]);
  const placesShown = useMemo(() => placeFeatures(places), [places]);
  const planShownOnMap = useMemo(() => planFeatures(plan), [plan]);

  // What lies over the map: the banners from its top, the sheet from above the switcher (the
  // bottom inset of the tabs holds the switcher's room, `Routes.tsx`).
  const top = insets.top + theme.space[2];
  // The middle of the map stays under the search bar.
  const underBar = top + MAP_BUTTON + theme.space[2];
  // The attribution stays under all that lies over the top of the map, banners, the bar of the
  // route and the card that names a place included, as high as they were last drawn (issue #8).
  const [barsHeight, setBarsHeight] = useState(MAP_BUTTON);
  const sheetBottom = insets.bottom;
  const overSheet = sheetBottom + SHEET_FOLDED + theme.space[3];
  const openHeight = Math.min(
    window.height * SHEET_SHARE,
    window.height - sheetBottom - top - MAP_BUTTON - theme.space[4],
  );

  return (
    <Screen
      bare
      title={t("tabs.map")}
      // The search over everything of the map, the keyboard up (G5), read alone (issue #8).
      covered={search.open}
      layer={
        search.open ? (
          <SearchPanel
            typed={search.typed}
            onType={search.type}
            rows={search.rows}
            note={search.note}
            onPick={pickRow}
            onClose={search.close}
            top={top}
            bottom={insets.bottom}
            side={{ left: insets.left + theme.space[3], right: insets.right + theme.space[3] }}
          />
        ) : null
      }
    >
      <RutsaMap
        style={{ flex: 1 }}
        opening={opening}
        route={routeShown}
        position={position}
        inset={{ top: underBar, bottom: overSheet }}
        attributionTop={top + barsHeight + theme.space[2]}
        cameraRef={camera}
        onReady={() => setMapReady(true)}
        onUserMove={() => setFollow(followAfter({ type: "gesture" }))}
        onCameraChange={search.onCameraChange}
        places={placesShown}
        plan={planShownOnMap}
        planDim={Boolean(active)}
        onStopPress={(stop) => pickOnMap({ kind: "stop", stop })}
        annotation={annotation}
        onLongPress={(at) => pickOnMap({ kind: "pin", at })}
        onPress={closePicked}
        onPlacePress={(id) => {
          const place = places.find((p) => p.id === id);
          if (place !== undefined) pickOnMap({ kind: "place", place });
        }}
        testID="map"
      />

      <View
        pointerEvents="box-none"
        style={{
          position: "absolute",
          top,
          left: insets.left + theme.space[3],
          right: insets.right + theme.space[3],
          gap: theme.space[2],
        }}
        onLayout={(event) => setBarsHeight(event.nativeEvent.layout.height)}
      >
        {recoveredStaleFile && !restoredRead ? (
          <Banner
            tone="warning"
            title={t("home.restored.title")}
            message={t("home.restored.message")}
            action={{
              label: t("home.restored.action"),
              onPress: () => {
                restoredNoteRead = true;
                setRestoredRead(true);
              },
            }}
            testID="restored"
          />
        ) : null}
        {shown ? (
          <Banner
            tone={shown.tone}
            title={shown.title}
            {...(shown.action ? { action: shown.action } : {})}
            testID={`warning-${warning?.kind ?? ""}`}
          />
        ) : null}
        <SearchBar onOpen={search.show} />
        {planShown(plan) ? (
          <PlanBar
            text={planText(plan, places, planWords)}
            note={away === null ? null : t("plan.away", { distance: formatKm(away, LANGUAGE) })}
            onClose={() => {
              setPlan(NO_PLAN);
              if (picked?.kind === "stop") closePicked();
            }}
          />
        ) : null}
        {naming === null ? null : (
          <PlaceNamer
            initial={naming.initial}
            error={nameError}
            busy={saving}
            onSave={save}
            onCancel={closePicked}
          />
        )}
        {warning?.kind === "signal" ? (
          <View
            style={{
              padding: theme.space[3],
              borderRadius: GROUP_RADIUS / 2,
              backgroundColor: theme.c.surface,
            }}
          >
            <Text tone="muted" testID="signal-detail">
              {tp("recording.signal.detail", warning.note.dropped, {
                total: warning.note.stored,
              })}
            </Text>
          </View>
        ) : null}
      </View>

      {pickedCard === null ? null : (
        <View
          style={{
            position: "absolute",
            left: insets.left + theme.space[3],
            right: insets.right + theme.space[3],
            bottom: overSheet,
          }}
        >
          {pickedCard}
        </View>
      )}

      {/* Show my location rests while a card of the map stands where it is. */}
      <View
        style={{
          position: "absolute",
          right: insets.right + theme.space[3],
          bottom: overSheet,
          display: pickedCard === null ? "flex" : "none",
        }}
      >
        <MapButton
          icon="locate"
          label={t("map.locate")}
          active={follow === "follow" && position !== null}
          onPress={locate}
          testID="locate"
        />
      </View>

      <MapSheet
        today={formatKm(sum.todayM, LANGUAGE)}
        month={formatKm(sum.monthM, LANGUAGE)}
        lines={recentTrips(trips, now, zone).map((trip) =>
          recentLine(trip, now, LANGUAGE, zone, {
            today: t("day.today"),
            yesterday: t("day.yesterday"),
            trips: (count) => tp("trips.count", count),
            manual: t("trips.manual"),
          }),
        )}
        onOpen={(id) => nav.push({ name: "trip", id })}
        onHistory={() => nav.tab("history")}
        bottom={sheetBottom}
        openHeight={openHeight}
        folded={picked !== null}
      />
    </Screen>
  );
}
