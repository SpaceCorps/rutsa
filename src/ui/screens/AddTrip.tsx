import { Banner, Text, useTheme, useWords } from "@obop/ui-native";
import { useCallback, useState } from "react";
import { Alert, Keyboard, View } from "react-native";
import { DETAIL_MAX } from "../../core/details.ts";
import {
  FAST_KMH,
  checkManual,
  durationFromParts,
  parseDuration,
  type ManualField,
  type ManualForm,
} from "../../core/manual.ts";
import { dayKey, formatClock, formatKm, momentOf, phoneTimeZone } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { Screen } from "../components/Screen.tsx";
import { addManualTrip } from "../../native/actions.ts";
import { CurrentWidget } from "../components/CurrentWidget.tsx";
import { DetailRow } from "../components/DetailRow.tsx";
import { Group } from "../components/Group.tsx";
import { InlineText } from "../components/InlineText.tsx";
import { MarksCard } from "../components/RouteCard.tsx";
import { ScreenHeader } from "../components/ScreenHeader.tsx";
import { useMapSearch } from "../hooks/geocode.ts";
import { usePlaces } from "../hooks/places.ts";
import { useLastPlace, useTrips } from "../hooks/trips.ts";
import { GROUP_INSET, HEADER_BUTTON } from "../look.ts";
import { DurationInput, type DurationParts } from "../trip-form/DurationInput.tsx";
import { MarkRoute } from "../trip-form/MarkRoute.tsx";
import { NoteCard } from "../trip-form/NoteCard.tsx";
import { DateRow, StartPicker } from "../trip-form/pickers.tsx";
import { PlaceRow } from "../trip-form/PlaceRow.tsx";
import { clockOf, problemText } from "../view/manual-text.ts";
import { lastRecordedTrip, openingView } from "../view/map-camera.ts";
import {
  endNames,
  NO_PLAN,
  planMeters,
  planPoints,
  refillEnds,
  type Plan,
} from "../view/map-plan.ts";
import { formatElapsed } from "../view/recording-view.ts";
import type { Nav } from "../view/router.ts";
import { tripTimes } from "../view/trip-view.ts";

/**
 * A trip added by hand (D7, BR-28), in the look of a trip's screen. Under the header "Manual add"
 * the current widget of the trip being typed, state New: its name typed in place, the big time is
 * how long it took, its hours, minutes and seconds typed in place (each empty part is 0, shown as
 * a grey "00"), its km the length of the route marked on the map (G4c, grey "0.0 km" without one),
 * and the time at the bottom right is when it started, chosen with the clock of the system on a
 * tap. The start is at first the moment the screen was opened. Under it the map of the route, where
 * a trip's screen has it: a tap opens the map over the whole screen to mark it (`MarkRoute`). Then
 * From and To typed in place, filled with the names of the saved places at the ends of the route
 * where they are empty (`refillEnds`); then Date (a picker) and Time, the start and the end that follows
 * from the duration (`08:30–09:15`, an end on another day with that day in brackets, as on a
 * trip's screen); then Note, at least as high as it is wide; Back and Save are the round buttons
 * of the header. Save checks it all (`checkManual`): each problem is said under its place, and an
 * average speed over `FAST_KMH` asks first. The trip is stored as manual and the screen goes back.
 * Reachable without location (US-18 AC1). Its parts are in `ui/trip-form/`.
 */
export function AddTrip({ store, nav }: { store: TripRepository; nav: Nav }) {
  const theme = useTheme();
  const shared = useWords();
  const { trips } = useTrips(store);
  const zone = phoneTimeZone();
  const places = usePlaces();
  // Where the map stands without a route: the last place of the last trip, as on the home screen.
  const lastPlace = useLastPlace(store, lastRecordedTrip(trips)?.id ?? null);
  const empty = openingView(null, lastPlace);
  // The route marked on the map (G4c), and whether the map lies over the form to mark it.
  const [plan, setPlan] = useState<Plan>(NO_PLAN);
  const [marking, setMarking] = useState(false);
  // The search of its map (G5b): held here, since the layer of the map reaches no network.
  const search = useMapSearch(places);
  const closeSearch = search.close;
  const closeMarking = useCallback(() => {
    closeSearch();
    setMarking(false);
  }, [closeSearch]);
  // The names the route gave From and To last, so a name it gave follows it and a typed one stays.
  const [named, setNamed] = useState<{ from: string | null; to: string | null }>({
    from: null,
    to: null,
  });
  const [form, setForm] = useState<Omit<ManualForm, "route">>(() => {
    // The moment Add trip was pressed: the start until another is chosen.
    const opened = Date.now();
    return {
      name: "",
      date: dayKey(opened, zone),
      start: formatClock(opened, "en-GB", zone),
      // Made of `parts` below.
      duration: "",
      from: "",
      to: "",
      note: "",
    };
  });
  // Problems are said once Save was pressed, and from then on as the driver types.
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  // The hours, minutes and seconds of the duration as typed; an empty part is 0.
  const [parts, setParts] = useState<DurationParts>({ hours: "", minutes: "", seconds: "" });

  const now = Date.now();
  const duration = durationFromParts(parts.hours, parts.minutes, parts.seconds);
  const result = checkManual({ ...form, duration, route: planPoints(plan) }, now, zone, trips);
  const set = (field: Exclude<ManualField, "route">) => (text: string) =>
    setForm((f) => ({ ...f, [field]: text }));
  const metres = planMeters(plan);

  /** A new route: From and To follow the places at its ends where the driver typed nothing. */
  const changeRoute = (next: Plan) => {
    const names = endNames(next, places);
    setPlan(next);
    setForm((f) => ({ ...f, ...refillEnds(f, named, names) }));
    setNamed(names);
  };
  const problem = (field: ManualField): string | undefined => {
    const found = result.problems[field];
    return tried && found ? problemText(found, field) : undefined;
  };

  const start = clockOf(form.start) ?? { hour: 12, minute: 0 };
  const seconds = parseDuration(duration) ?? 0;
  /** What the pickers open on, as the phone's clock reads them. */
  const values = {
    date: new Date(momentOf(form.date, 12, 0, zone)),
    start: new Date(momentOf(form.date, start.hour, start.minute, zone)),
  };

  const save = () => {
    setTried(true);
    const trip = result.trip;
    if (trip === null) return;
    const keep = () => {
      setSaving(true);
      setFailed(false);
      addManualTrip(trip).then(
        () => nav.back(),
        () => {
          setSaving(false);
          setFailed(true);
        },
      );
    };
    if (result.speedKmh !== null && result.speedKmh > FAST_KMH) {
      Alert.alert(
        t("manual.fast.title"),
        t("manual.fast.message", { speed: Math.round(result.speedKmh) }),
        [
          { text: t("common.cancel"), style: "cancel" },
          { text: t("manual.fast.save"), onPress: keep },
        ],
      );
      return;
    }
    keep();
  };

  // The number the trip gets when it is saved without a name, as the store gives it.
  const number = Math.max(0, ...trips.map((trip) => trip.number ?? 0)) + 1;
  const times =
    result.times === null
      ? form.start
      : // As on a trip's screen: an end on another day says that day in brackets.
        tripTimes(result.times, LANGUAGE, zone);
  // A duration that cannot be (minutes over 59) or none at all is said under the widget, where it
  // is typed; an end after now under Time.
  const endFuture = result.problems.duration === "end_future";
  const widgetProblem = (endFuture ? undefined : problem("duration")) ?? problem("name");
  const routeProblem = problem("route");

  return (
    <View style={{ flex: 1 }}>
      <Screen
        // Under the map of the route the form is not read out (issue #8).
        covered={marking}
        floatingHeaderHeight={HEADER_BUTTON}
        title={t("manual.title")}
        // Back at the left (nothing is saved), Save at the right, filled: the action of the screen.
        titleSlot={
          <ScreenHeader
            title={t("manual.title")}
            left={{
              icon: "back",
              label: shared.back,
              onPress: nav.back,
              disabled: saving,
              testID: "manual-back",
            }}
            right={{
              icon: "check",
              label: t("common.save"),
              onPress: save,
              look: "filled",
              busy: saving,
              testID: "manual-save",
            }}
          />
        }
      >
        {failed ? <Banner tone="danger" title={t("manual.failed")} testID="manual-failed" /> : null}

        {/* The card of the trip, as on a trip's screen: the name and the km typed in place, the
        duration and the start chosen with a tap. */}
        <View style={{ gap: theme.space[1] }}>
          <CurrentWidget
            trip={{ state: "new", name: null, number }}
            elapsed={formatElapsed(seconds * 1000)}
            km=""
            clock={form.start}
            nameSlot={
              <InlineText
                value={form.name === "" ? null : form.name}
                placeholder={t("trip.untitled", { number })}
                label={t("details.name")}
                onChange={set("name")}
                look="label"
                // Not named yet: grey, as every field not given on this screen.
                placeholderTone="muted"
                maxLength={DETAIL_MAX.name}
                testID="manual-name-input"
              />
            }
            elapsedSlot={
              <DurationInput
                parts={parts}
                onChange={(part, text) => setParts((p) => ({ ...p, [part]: text }))}
              />
            }
            kmSlot={
              <Text variant="title" tone={metres === null ? "muted" : "default"} testID="manual-km">
                {formatKm(metres ?? 0, LANGUAGE)}
              </Text>
            }
            clockSlot={
              <StartPicker
                value={values.start}
                shown={form.start}
                onPick={(date) => set("start")(formatClock(date.getTime(), "en-GB", zone))}
              />
            }
          />
          {widgetProblem ? (
            <View style={{ paddingHorizontal: GROUP_INSET }}>
              <Text variant="caption" tone="danger" testID="manual-widget-problem">
                {widgetProblem}
              </Text>
            </View>
          ) : null}
        </View>

        {/* The route, where a trip's screen has its map; drawn again when the map closes. */}
        <View style={{ gap: theme.space[1] }}>
          {marking ? null : (
            <MarksCard
              plan={plan}
              empty={empty}
              hint={t("manual.route.hint")}
              label={t("manual.route")}
              onOpen={() => {
                // The keyboard goes first: a field still being typed in would not take the name
                // the map gives From or To (issue #13).
                Keyboard.dismiss();
                setMarking(true);
              }}
              testID="manual-route"
            />
          )}
          {routeProblem ? (
            <View style={{ paddingHorizontal: GROUP_INSET }}>
              <Text variant="caption" tone="danger" testID="manual-route-problem">
                {routeProblem}
              </Text>
            </View>
          ) : null}
        </View>

        <Group>
          {(["from", "to"] as const).map((field) => (
            <PlaceRow
              key={field}
              field={field}
              value={form[field] === "" ? null : form[field]}
              onChange={set(field)}
              error={problem(field)}
              testID={`manual-${field}`}
              inputTestID={`manual-${field}-input`}
            />
          ))}
        </Group>

        <Group>
          <DateRow
            value={values.date}
            max={new Date(now)}
            zone={zone}
            otherYear={form.date.slice(0, 4) !== dayKey(now, zone).slice(0, 4)}
            error={problem("date")}
            onPick={(date) => set("date")(dayKey(date.getTime(), zone))}
          />
          <DetailRow
            label={t("trip.time")}
            error={problem("start") ?? (endFuture ? problem("duration") : undefined)}
            testID="manual-time"
          >
            <Text tone="muted">{times}</Text>
          </DetailRow>
        </Group>

        <NoteCard
          value={form.note === "" ? null : form.note}
          onChange={set("note")}
          error={problem("note")}
          testID="manual-note"
        />
      </Screen>
      {marking ? (
        <MarkRoute
          plan={plan}
          onChange={changeRoute}
          onClose={closeMarking}
          empty={empty}
          places={places}
          search={search}
        />
      ) : null}
    </View>
  );
}
