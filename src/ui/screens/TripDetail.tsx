import { Banner, Text, useTheme, useWords } from "@obop/ui-native";
import { useEffect, useRef, useState } from "react";
import { Alert, Animated, Keyboard } from "react-native";
import type { TripDetails } from "../../core/details.ts";
import { gapMeters, openGaps } from "../../core/gaps.ts";
import { formatKm, phoneTimeZone } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t, tp } from "../../i18n/index.ts";
import { Screen } from "../components/Screen.tsx";
import { deleteTrip, updateTripDetails } from "../../native/actions.ts";
import { CurrentWidget } from "../components/CurrentWidget.tsx";
import { DetailRow } from "../components/DetailRow.tsx";
import { Group } from "../components/Group.tsx";
import { ScreenHeader } from "../components/ScreenHeader.tsx";
import { TripNameInput } from "../components/TripNameInput.tsx";
import { useNow } from "../hooks/phone.ts";
import { useGaps, useMarks, useProgress, useRoute, useTrips } from "../hooks/trips.ts";
import { MarksCard, RouteCard } from "../components/RouteCard.tsx";
import { askGap } from "../record/gap-question.ts";
import { gapTimes } from "../view/gap-view.ts";
import { DEFAULT_VIEW, showsRoute } from "../view/map-camera.ts";
import { planOf } from "../view/map-plan.ts";
import type { Nav } from "../view/router.ts";
import { tripName, typedName } from "../view/trip-label.ts";
import { tripDate, tripTimes } from "../view/trip-view.ts";
import { widgetValues } from "../view/widget-values.ts";
import { HEADER_BUTTON } from "../look.ts";
import { DeleteTripButton } from "../trip-form/DeleteTripButton.tsx";
import { NoteCard } from "../trip-form/NoteCard.tsx";
import { PlaceRow } from "../trip-form/PlaceRow.tsx";

/**
 * One trip (D6), the open one too. On top the current widget of the home screen, in the same place
 * (under the same header): its name, typed in place, its state, its time without the pauses, its
 * km and when it started or ended (with its day when not today). Under it From and To ("Not
 * given" when empty), then its date and times and how many positions a recorded trip has and how many the
 * distance left out (the kind of a trip is marked in the list, BR-28), and each gap in its recording
 * (G6) with its answer, a banner with Decide over the details while one is not answered; then its
 * note (an empty
 * block when there is none), at least as high as it is wide. While the trip is open its time, km and
 * positions grow as it records. Back at the left of the header, Edit at the right: the screen is
 * read only until Edit is pressed; then the name, From, To and Note are typed where they stand
 * (`InlineText`), Back becomes Cancel ("x": what was typed is dropped) and Edit becomes Done
 * ("✓": what was typed is kept, all at once), and a red Delete trip (asked first) comes under
 * the note; the open trip has none: it is stopped on the home screen. The edit of its parts
 * (times, km) is in stage 2.
 *
 * After `TripDetail` of `mileage-app` (`src/ui/screens/TripDetail.tsx`), without its server: no
 * purpose (stage 2), no submit, and Delete instead of Discard with a reason.
 */
export function TripDetail({ store, nav, id }: { store: TripRepository; nav: Nav; id: string }) {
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
  // The gaps in its recording (G6): cut out of its route, and asked while not answered.
  const gaps = useGaps(store, trip?.source === "recorded" ? trip.id : null, trip?.state ?? null);
  // Answered here, hidden at once, before the gaps are read again.
  const [answered, setAnswered] = useState<readonly number[]>([]);
  // The route a trip added by hand was marked with (G4c), for the same card.
  const marks = useMarks(store, trip?.source === "manual" ? trip.id : null);
  const now = useNow(open ? 1000 : 60_000);
  const words = useWords();
  const [saveFailed, setSaveFailed] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  // Read only until Edit is pressed.
  const [editing, setEditing] = useState(false);
  // What was typed while editing, kept by Done and dropped by Cancel.
  const [draft, setDraft] = useState<Partial<Record<keyof TripDetails, string>>>({});
  // Changed by Cancel, so the fields are drawn again with what is stored.
  const [session, setSession] = useState(0);
  const deletable = editing && !open;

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
  const openGap = openGaps(gaps).find((gap) => !answered.includes(gap.seq)) ?? null;
  const ask = (gap: (typeof gaps)[number]) =>
    askGap(trip.id, gap, {
      onAnswered: (seq) => setAnswered((a) => [...a, seq]),
      onMark: (seq) => nav.push({ name: "gap", id: trip.id, seq }),
    });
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

  /** Done: keeps what was typed, all of it at once, and the screen is read only again. */
  const done = () => {
    Keyboard.dismiss();
    setEditing(false);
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
    setSession((s) => s + 1);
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
    <Screen
      floatingHeaderHeight={HEADER_BUTTON}
      title={name}
      // A header as high as the home screen's, so the current widget stands where it stood there
      // when it was tapped. Back at the left and the pill Edit at the right; while editing, Cancel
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
                  text: t("header.edit"),
                  label: t("header.edit"),
                  onPress: () => setEditing(true),
                  testID: "trip-edit",
                }
          }
        />
      }
    >
      {/* The card of the trip, as on the home screen, with its name typed in place. */}
      <CurrentWidget
        trip={trip}
        {...widgetValues(trip, progress, now, LANGUAGE, zone)}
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
        {!showsRoute(trip, points.length, marks.length) ? null : trip.source === "recorded" ? (
          <RouteCard
            points={points}
            gaps={gaps}
            onOpen={() => nav.push({ name: "route", id: trip.id })}
          />
        ) : (
          <MarksCard
            plan={planOf(marks)}
            empty={DEFAULT_VIEW}
            label={t("trip.route.card")}
            onOpen={() => nav.push({ name: "route", id: trip.id })}
            testID="trip-route"
          />
        )}

        {openGap === null ? null : (
          <Banner
            tone="warning"
            title={t("gap.banner", { times: gapTimes(openGap, LANGUAGE, zone) })}
            action={{ label: t("gap.decide"), onPress: () => ask(openGap) }}
            testID="trip-gap-banner"
          />
        )}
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
              value={trip[field]}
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
          {gaps.map((gap) => {
            const times = gapTimes(gap, LANGUAGE, zone);
            const text =
              gap.answer === "marked"
                ? t("trip.gap.marked", {
                    times,
                    distance: formatKm(gapMeters(gap), LANGUAGE),
                  })
                : gap.answer === "skip" || answered.includes(gap.seq)
                  ? t("trip.gap.skipped", { times })
                  : t("trip.gap.open", { times });
            // A tap asks again, also to change an answer (G6b).
            return (
              <DetailRow
                key={gap.seq}
                label={t("trip.gap")}
                onPress={() => ask(gap)}
                testID={`trip-gap-${gap.seq}`}
              >
                <Text tone="muted">{text}</Text>
              </DetailRow>
            );
          })}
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
  );
}
