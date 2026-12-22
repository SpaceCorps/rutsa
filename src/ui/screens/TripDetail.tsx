import { Banner, Text, useTheme, useWords } from "@obop/ui-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Animated, BackHandler, Keyboard, View, type HostInstance } from "react-native";
import type { TripDetails } from "../../core/details.ts";
import { FAST_KMH, checkRoute, speedKmh } from "../../core/manual.ts";
import { phoneTimeZone } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t, tp } from "../../i18n/index.ts";
import { Screen } from "../components/Screen.tsx";
import { deleteTrip, updateTripDetails, updateTripRoute } from "../../native/actions.ts";
import { CurrentWidget } from "../components/CurrentWidget.tsx";
import { DetailRow } from "../components/DetailRow.tsx";
import { Group } from "../components/Group.tsx";
import { Menu } from "../components/Menu.tsx";
import { ScreenHeader } from "../components/ScreenHeader.tsx";
import { TripNameInput } from "../components/TripNameInput.tsx";
import { useMapSearch } from "../hooks/geocode.ts";
import { useNow } from "../hooks/phone.ts";
import { usePlaces } from "../hooks/places.ts";
import { useMarks, useProgress, useRoute, useTrips } from "../hooks/trips.ts";
import { MarksCard, RouteCard } from "../components/RouteCard.tsx";
import { DEFAULT_VIEW, showsRoute } from "../view/map-camera.ts";
import {
  endNames,
  planMeters,
  planOf,
  planPoints,
  refillEnds,
  type Plan,
} from "../view/map-plan.ts";
import { problemText } from "../view/manual-text.ts";
import type { Nav } from "../view/router.ts";
import { tripName, typedName } from "../view/trip-label.ts";
import { tripDate, tripTimes } from "../view/trip-view.ts";
import { widgetValues } from "../view/widget-values.ts";
import { GROUP_INSET, HEADER_BUTTON } from "../look.ts";
import { DeleteTripButton } from "../trip-form/DeleteTripButton.tsx";
import { MarkRoute } from "../trip-form/MarkRoute.tsx";
import { NoteCard } from "../trip-form/NoteCard.tsx";
import { PlaceRow } from "../trip-form/PlaceRow.tsx";

/**
 * One trip (D6), the open one too. On top the current widget of the home screen, in the same place
 * (under the same header): its name, typed in place, its state, its time without the pauses, its
 * km and when it started or ended (with its day when not today). Under it From and To ("Not
 * given" when empty), then its date and times and how many positions a recorded trip has and how many the
 * distance left out (the kind of a trip is marked in the list, BR-28), then its note (an empty
 * block when there is none), at least as high as it is wide. While the trip is open its time, km and
 * positions grow as it records. Back at the left of the header, "⋯" at the right, whose menu
 * holds Edit and Export PDF (the PDF of a trip that ended, `TripExport`): the screen is read only
 * until Edit is pressed; then the name, From, To and Note are typed where they stand
 * (`InlineText`), Back becomes Cancel ("x": what was typed is dropped) and Edit becomes Done
 * ("✓": what was typed is kept, all at once), and a red Delete trip (asked first) comes under
 * the note; the open trip has none: it is stopped on the home screen. While a trip added by hand is
 * edited, a tap on its map opens it over the screen to mark the route again (`MarkRoute`, a layer,
 * so what was typed stays): its km follow the new line at once and are kept with Done, never typed
 * (issue #11). While editing nothing leaves the screen with what was typed (issue #12): the
 * switcher with its tabs goes, the map of a recorded trip opens nothing, and the system's Back
 * leaves the edit, asking first when something was typed. The edit of the times is in stage 2.
 *
 * After `TripDetail` of `mileage-app` (`src/ui/screens/TripDetail.tsx`), without its server: no
 * purpose (stage 2), no submit, and Delete instead of Discard with a reason.
 */
export function TripDetail({
  store,
  nav,
  id,
  onEditing,
}: {
  store: TripRepository;
  nav: Nav;
  id: string;
  /**
   * Told whether the trip is being edited, so the switcher with its tabs goes meanwhile: a tab
   * would leave the screen and drop what was typed (issue #12).
   */
  onEditing?: (editing: boolean) => void;
}) {
  const theme = useTheme();
  const { trips, loaded } = useTrips(store);
  const trip = trips.find((x) => x.id === id) ?? null;
  const open = trip !== null && trip.state !== "ended";
  // The count of a recorded trip: read again as positions are stored, so it grows while it records.
  const progress = useProgress(
    store,
    trip?.source === "recorded" ? trip.id : null,
    trip?.state ?? null,
  );
  // Its positions, for its route on a map (G3): read as its count is, growing while it records.
  const points = useRoute(store, trip?.source === "recorded" ? trip.id : null, trip?.state ?? null);
  // The route a trip added by hand was marked with (G4c), for the same card.
  const marks = useMarks(store, trip?.source === "manual" ? trip.id : null);
  const now = useNow(open ? 1000 : 60_000);
  const words = useWords();
  const [saveFailed, setSaveFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  // Read only until Edit is pressed.
  const [editing, setEditing] = useState(false);
  // The menu of "⋯" at the top right (Edit, Export PDF), and its button, which it opens under.
  const [menuOpen, setMenuOpen] = useState(false);
  const moreButton = useRef<HostInstance>(null);
  // What was typed while editing, kept by Done and dropped by Cancel.
  const [draft, setDraft] = useState<Partial<Record<keyof TripDetails, string>>>({});
  // Changed by Cancel, so the fields are drawn again with what is stored.
  const [session, setSession] = useState(0);
  const deletable = editing && !open;
  // The route of a trip added by hand marked again while editing (issue #11): `null` while it is
  // the stored one. Whether its map lies over the screen, and the names its ends gave From and To
  // last, so a name it gave follows it and a typed one stays (as on Manual add).
  const [routeDraft, setRouteDraft] = useState<Plan | null>(null);
  const [marking, setMarking] = useState(false);
  const [routeNamed, setRouteNamed] = useState<{ from: string | null; to: string | null } | null>(
    null,
  );
  const [routeTried, setRouteTried] = useState(false);
  const places = usePlaces();
  const search = useMapSearch(places);
  const closeSearch = search.close;
  const closeMarking = useCallback(() => {
    closeSearch();
    setMarking(false);
  }, [closeSearch]);

  // The switcher goes while the trip is edited, and comes back when the screen goes (issue #12).
  useEffect(() => {
    onEditing?.(editing);
  }, [editing, onEditing]);
  useEffect(() => () => onEditing?.(false), [onEditing]);

  // The system's Back while editing leaves the edit, not the screen: at once when nothing was
  // typed, else after asking, so nothing typed is lost without a word (issue #12). The map of the
  // route, when it lies over the screen, takes Back first (`MarkRoute`).
  const changed = Object.keys(draft).length > 0 || routeDraft !== null;
  const leaveEditRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    if (!editing) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      leaveEditRef.current();
      return true;
    });
    return () => subscription.remove();
  }, [editing]);

  // The details come in softly under the card of the trip, which does not move.
  const fade = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(fade, { toValue: 1, duration: 200, useNativeDriver: true }).start();
  }, [fade]);

  if (trip === null) {
    return (
      <Screen
        floatingHeaderHeight={HEADER_BUTTON}
        title={t("trip.title")}
        titleSlot={
          <ScreenHeader
            title={t("trip.title")}
            left={{ icon: "back", label: words.back, onPress: nav.back, testID: "trip-back" }}
          />
        }
      >
        {loaded ? (
          <Text tone="muted" testID="trip-notfound">
            {t("trip.notfound")}
          </Text>
        ) : null}
      </Screen>
    );
  }

  const zone = phoneTimeZone();
  const positions =
    progress === null
      ? null
      : progress.dropped === 0
        ? tp("trip.positions.count", progress.points)
        : t("trip.positions.dropped", {
            positions: tp("trip.positions.count", progress.points),
            dropped: progress.dropped,
          });
  const name = tripName(trip, (number) =>
    number === null ? t("trip.title") : t("trip.untitled", { number }),
  );
  // The default an untitled trip is called by; the title holds it as text, to be typed over.
  const defaultName = trip.name === null ? name : null;

  /** One detail as it is typed, kept in the draft until Done. */
  const type = (field: keyof TripDetails) => (text: string) =>
    setDraft((d) => ({ ...d, [field]: text }));

  const storedPlan = planOf(marks);
  const plan = routeDraft ?? storedPlan;
  const draftMetres = routeDraft === null ? null : planMeters(routeDraft);
  const routeCheck = routeDraft === null ? null : checkRoute(planPoints(routeDraft));
  const routeProblem =
    routeTried && routeCheck?.problem !== undefined
      ? problemText(routeCheck.problem, "route")
      : null;

  /** A route marked again: From and To follow the places at its ends where nothing was typed. */
  const changeRoute = (next: Plan) => {
    const before = routeNamed ?? endNames(storedPlan, places);
    const now = endNames(next, places);
    const typed = { from: draft.from ?? trip.from ?? "", to: draft.to ?? trip.to ?? "" };
    const filled = refillEnds(typed, before, now);
    setDraft((d) => ({
      ...d,
      ...(filled.from === typed.from ? {} : { from: filled.from }),
      ...(filled.to === typed.to ? {} : { to: filled.to }),
    }));
    setRouteNamed(now);
    setRouteDraft(next);
  };

  /** Done: a route marked again is checked first, and a fast one asked about, as on Manual add. */
  const done = () => {
    if (routeDraft !== null && routeCheck !== null) {
      setRouteTried(true);
      if (routeCheck.problem !== undefined || routeCheck.distanceM === null) return;
      const speed =
        trip.endedAt === null ? null : speedKmh(routeCheck.distanceM, trip.startedAt, trip.endedAt);
      if (speed !== null && speed > FAST_KMH) {
        Alert.alert(
          t("manual.fast.title"),
          t("manual.fast.message", { speed: Math.round(speed) }),
          [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("manual.fast.save"), onPress: keep },
          ],
        );
        return;
      }
    }
    keep();
  };

  /** Keeps what was typed and the route marked, all of it at once; read only again. */
  const keep = () => {
    Keyboard.dismiss();
    setEditing(false);
    if (routeDraft !== null) {
      setSaveFailed(false);
      updateTripRoute(trip.id, planPoints(routeDraft)).catch(() => setSaveFailed(true));
    }
    setRouteDraft(null);
    setRouteNamed(null);
    setRouteTried(false);
    if (Object.keys(draft).length > 0) {
      const details: TripDetails = {
        // The default left as it is stays no name, so the trip keeps its number.
        name: draft.name === undefined ? trip.name : typedName(draft.name, defaultName),
        from: draft.from ?? trip.from,
        to: draft.to ?? trip.to,
        note: draft.note ?? trip.note,
      };
      setSaveFailed(false);
      updateTripDetails(trip.id, details).catch(() => setSaveFailed(true));
    }
    setDraft({});
  };

  /** Cancel: what was typed is dropped, the fields show what is stored, read only again. */
  const cancel = () => {
    Keyboard.dismiss();
    setEditing(false);
    setDraft({});
    setRouteDraft(null);
    setRouteNamed(null);
    setRouteTried(false);
    setSession((s) => s + 1);
  };

  leaveEditRef.current = () => {
    if (!changed) {
      cancel();
      return;
    }
    Alert.alert(t("trip.discard.title"), t("trip.discard.message"), [
      { text: t("trip.discard.keep"), style: "cancel" },
      { text: t("trip.discard.drop"), style: "destructive", onPress: cancel },
    ]);
  };

  const confirmDelete = () => {
    Alert.alert(t("trip.delete.title"), t("trip.delete.message"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.delete"),
        style: "destructive",
        onPress: () => {
          setDeleting(true);
          setDeleteFailed(false);
          deleteTrip(trip.id).then(
            () => nav.back(),
            () => {
              setDeleting(false);
              setDeleteFailed(true);
            },
          );
        },
      },
    ]);
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen
        // Under the map of the route the form is not read out (issue #8).
        covered={marking}
        floatingHeaderHeight={HEADER_BUTTON}
        title={name}
        // A header as high as the home screen's, so the current widget stands where it stood there
        // when it was tapped. Back at the left and "⋯" (its menu) at the right; while editing, Cancel
        // ("x") at the left and Done ("✓", filled) at the right.
        titleSlot={
          <ScreenHeader
            title={t("trip.title")}
            left={
              editing
                ? {
                    icon: "close",
                    label: t("common.cancel"),
                    onPress: cancel,
                    disabled: deleting,
                    testID: "trip-cancel",
                  }
                : {
                    icon: "back",
                    label: words.back,
                    onPress: nav.back,
                    disabled: deleting,
                    testID: "trip-back",
                  }
            }
            right={
              editing
                ? {
                    icon: "check",
                    label: t("header.done"),
                    look: "filled",
                    onPress: done,
                    disabled: deleting,
                    testID: "trip-done",
                  }
                : {
                    icon: "more",
                    label: t("trip.more"),
                    onPress: () => setMenuOpen(true),
                    anchor: moreButton,
                    testID: "trip-more",
                  }
            }
          />
        }
      >
        {/* The menu of "⋯": Edit, and the PDF of a trip that ended. */}
        <Menu
          open={menuOpen}
          anchor={moreButton}
          onClose={() => setMenuOpen(false)}
          items={[
            {
              label: t("header.edit"),
              icon: "pencil",
              onPress: () => setEditing(true),
              testID: "trip-edit",
            },
            {
              label: t("trip.export"),
              icon: "document",
              onPress: () => nav.push({ name: "export", id: trip.id }),
              disabled: open,
              testID: "trip-export",
            },
          ]}
          testID="trip-menu"
        />
        {/* The card of the trip, as on the home screen, with its name typed in place. */}
        <CurrentWidget
          trip={trip}
          // A route marked again counts at once, before Done keeps it.
          {...widgetValues(
            draftMetres === null ? trip : { ...trip, distanceM: draftMetres },
            progress,
            now,
            LANGUAGE,
            zone,
          )}
          nameSlot={
            <TripNameInput
              key={session}
              trip={trip}
              onChange={type("name")}
              editable={editing}
              // Read only, "Untitled trip N" is the trip's name (black); while editing it is an
              // empty field (grey), as on Manual add.
              placeholderTone={editing ? "muted" : "text"}
            />
          }
        />

        {/* The rest comes in under the card, which stays in place. */}
        <Animated.View style={{ opacity: fade, gap: theme.space[4] }}>
          {/* Its route on a map, a tap opens it over the whole screen (G3); for a trip added by
          hand the route it was marked with (G4c). */}
          {trip.source === "recorded" ? (
            showsRoute(trip, points.length) ? (
              // Not opened while editing: the screen over this one would drop what was typed (#12).
              <RouteCard
                points={points}
                onOpen={editing ? undefined : () => nav.push({ name: "route", id: trip.id })}
              />
            ) : null
          ) : showsRoute(trip, points.length, planPoints(plan).length) || editing ? (
            // While editing, a tap marks the route again over the screen (issue #11); else it opens
            // the route over the whole screen. One added by hand before G4c gets its first route so.
            <View style={{ gap: theme.space[1] }}>
              {marking ? null : (
                <MarksCard
                  plan={plan}
                  empty={DEFAULT_VIEW}
                  hint={editing ? t("manual.route.hint") : undefined}
                  label={editing ? t("trip.route.mark") : t("trip.route.card")}
                  onOpen={
                    editing
                      ? () => {
                          // As on Manual add: a field being typed in takes no name from the map.
                          Keyboard.dismiss();
                          setMarking(true);
                        }
                      : () => nav.push({ name: "route", id: trip.id })
                  }
                  testID="trip-route"
                />
              )}
              {routeProblem !== null ? (
                <View style={{ paddingHorizontal: GROUP_INSET }}>
                  <Text variant="caption" tone="danger" testID="trip-route-problem">
                    {routeProblem}
                  </Text>
                </View>
              ) : null}
            </View>
          ) : null}

          {deleteFailed ? (
            <Banner tone="danger" title={t("trip.delete.failed")} testID="trip-delete-failed" />
          ) : null}
          {saveFailed ? (
            <Banner tone="danger" title={t("trip.details.failed")} testID="trip-save-failed" />
          ) : null}

          <Group>
            {(["from", "to"] as const).map((field) => (
              <PlaceRow
                // Drawn again by Cancel, with what is stored.
                key={`${field}-${session}`}
                field={field}
                value={draft[field] ?? trip[field]}
                onChange={type(field)}
                editable={editing}
                inputTestID={`trip-${field}`}
              />
            ))}
          </Group>

          {/* Its date, as on Manual add (read only: its edit is in stage 2), then its times. */}
          <Group>
            <DetailRow label={t("trip.date")} testID="trip-date">
              <Text tone="muted">{tripDate(trip, Date.now(), LANGUAGE, zone)}</Text>
            </DetailRow>
            <DetailRow label={t("trip.time")} testID="trip-time">
              <Text tone="muted">
                {open
                  ? t("trip.time.open", { start: tripTimes(trip, LANGUAGE, zone) })
                  : tripTimes(trip, LANGUAGE, zone)}
              </Text>
            </DetailRow>
            {trip.source === "recorded" ? (
              <DetailRow label={t("trip.positions")} testID="trip-positions">
                <Text tone="muted">{positions ?? ""}</Text>
              </DetailRow>
            ) : null}
          </Group>

          <NoteCard
            // Drawn again by Cancel, with what is stored.
            resetKey={session}
            value={trip.note}
            onChange={type("note")}
            editable={editing}
            testID="trip-note"
          />

          {/* While editing a trip that ended: Delete trip, asked first. */}
          {deletable ? <DeleteTripButton busy={deleting} onPress={confirmDelete} /> : null}
        </Animated.View>
      </Screen>
      {marking ? (
        <MarkRoute
          plan={plan}
          onChange={changeRoute}
          onClose={closeMarking}
          empty={DEFAULT_VIEW}
          places={places}
          search={search}
        />
      ) : null}
    </View>
  );
}
