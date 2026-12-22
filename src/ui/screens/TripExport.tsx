import { Banner, Button, Text, useInsets, useTheme } from "@obop/ui-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { WebView } from "react-native-webview";
import { phoneTimeZone } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { dropPdf, makePdf, sharePdf } from "../../native/document.ts";
import { drawMapPicture } from "../components/map/map-picture.ts";
import { Screen } from "../components/Screen.tsx";
import { ScreenHeader } from "../components/ScreenHeader.tsx";
import { useTrips } from "../hooks/trips.ts";
import { DOCUMENT, DOCUMENT_MAP, DOCUMENT_ROUTE } from "../look.ts";
import { PICTURE, pictureCamera, pictureStyle } from "../view/map-picture.ts";
import { planLine, planOf } from "../view/map-plan.ts";
import { pauseLinks, routeLines } from "../view/map-route.ts";
import type { Nav } from "../view/router.ts";
import { PAGE_POINTS, tripDocument } from "../view/trip-document.ts";

type Made =
  | { state: "making" }
  | { state: "ready"; html: string; uri: string }
  | { state: "failed" };

/**
 * The PDF of a trip (Export in the menu of its screen), over the whole screen as a document opened
 * on the phone: the round Close at the top left and the round Share at the top right, and under
 * them the page. While the PDF is made (the map of the route drawn, then the page printed: a few
 * seconds; offline the map is given up after `PICTURE_WAIT_MS`) a spinner says so; then the page shows,
 * drawn from the same HTML the PDF was printed from (`view/trip-document.ts`), and Share opens the
 * system's share sheet with the PDF: a chat, mail, print, Files. A PDF that could not be made says
 * so, with Try again.
 *
 * The preview runs no script and opens nothing: the page holds none, and a link would go nowhere.
 * The PDF is deleted when the screen closes (`native/document.ts`).
 */
export function TripExport({ store, nav, id }: { store: TripRepository; nav: Nav; id: string }) {
  const theme = useTheme();
  const insets = useInsets();
  const { trips, loaded } = useTrips(store);
  const trip = trips.find((x) => x.id === id) ?? null;
  const [made, setMade] = useState<Made>({ state: "making" });
  const [attempt, setAttempt] = useState(0);
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  // The PDF of this screen, deleted when it closes or a new one is made.
  const file = useRef<string | null>(null);

  // Made once the trip is read; again by Try again. Not again when the list of trips is read again.
  const ready = trip !== null;
  useEffect(() => {
    if (!ready || trip === null) return;
    let alive = true;
    setMade({ state: "making" });
    const recorded = trip.source === "recorded";
    Promise.all([
      recorded ? store.points(trip.id) : Promise.resolve([]),
      recorded ? Promise.resolve([]) : store.marks(trip.id),
      recorded ? store.progress(trip.id) : Promise.resolve(null),
    ])
      .then(async ([points, marks, count]) => {
        const route = recorded
          ? {
              lines: routeLines(points).features.map((line) => line.geometry.coordinates),
              pauses: pauseLinks(points).features.map((line) => line.geometry.coordinates),
            }
          : { lines: [planLine(planOf(marks))], pauses: [] };
        const camera = pictureCamera(route.lines);
        const map =
          camera === null
            ? null
            : await drawMapPicture(
                pictureStyle(DOCUMENT_MAP, route, DOCUMENT_ROUTE),
                camera,
                PICTURE,
              );
        if (!alive) return;
        const doc = tripDocument(
          {
            trip,
            lines: route.lines,
            map,
            closedMs: count?.closedMs ?? null,
            positions: count?.points ?? null,
            made: Date.now(),
            locale: LANGUAGE,
            timeZone: phoneTimeZone(),
          },
          DOCUMENT,
        );
        const uri = await makePdf(doc.html, doc.fileName, PAGE_POINTS);
        if (!alive) {
          dropPdf(uri);
          return;
        }
        if (file.current !== null && file.current !== uri) dropPdf(file.current);
        file.current = uri;
        setMade({ state: "ready", html: doc.html, uri });
      })
      .catch(() => alive && setMade({ state: "failed" }));
    return () => {
      alive = false;
    };
    // The trip as it was when the screen opened: a change of another trip makes no new PDF.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, attempt, store]);

  // The PDF goes with the screen.
  useEffect(
    () => () => {
      if (file.current !== null) dropPdf(file.current);
    },
    [],
  );

  const share = useCallback(() => {
    if (made.state !== "ready") return;
    setSharing(true);
    setShareFailed(false);
    sharePdf(made.uri, t("export.share")).then(
      () => setSharing(false),
      () => {
        setSharing(false);
        setShareFailed(true);
      },
    );
  }, [made]);

  return (
    <Screen bare title={t("export.title")}>
      <View style={{ flex: 1, paddingTop: insets.top + theme.space[2] }}>
        <ScreenHeader
          title={t("export.title")}
          left={{
            icon: "close",
            label: t("common.close"),
            onPress: nav.back,
            testID: "export-close",
          }}
          right={{
            icon: "share",
            label: t("export.share"),
            look: "filled",
            onPress: share,
            disabled: made.state !== "ready",
            busy: sharing,
            testID: "export-share",
          }}
        />
        {shareFailed ? (
          <View style={{ paddingHorizontal: theme.space[4], paddingTop: theme.space[3] }}>
            <Banner tone="danger" title={t("export.share.failed")} testID="export-share-failed" />
          </View>
        ) : null}
        <View
          style={{
            flex: 1,
            marginTop: theme.space[3],
            backgroundColor: DOCUMENT.backdrop,
            paddingBottom: insets.bottom,
          }}
        >
          {made.state === "ready" ? (
            <WebView
              source={{ html: made.html }}
              originWhitelist={["about:*"]}
              onShouldStartLoadWithRequest={(request) => request.url.startsWith("about:")}
              javaScriptEnabled={false}
              setSupportMultipleWindows={false}
              allowFileAccess={false}
              mixedContentMode="never"
              cacheEnabled={false}
              incognito
              style={{ flex: 1, backgroundColor: DOCUMENT.backdrop }}
              testID="export-preview"
            />
          ) : made.state === "failed" ? (
            <View style={{ padding: theme.space[4], gap: theme.space[3] }}>
              <Banner tone="danger" title={t("export.failed")} testID="export-failed" />
              <Button
                label={t("common.retry")}
                onPress={() => setAttempt((n) => n + 1)}
                testID="export-retry"
              />
            </View>
          ) : loaded && trip === null ? (
            <View style={{ padding: theme.space[4] }}>
              <Text tone="muted" testID="export-notfound">
                {t("trip.notfound")}
              </Text>
            </View>
          ) : (
            <View
              style={{
                flex: 1,
                alignItems: "center",
                justifyContent: "center",
                gap: theme.space[3],
              }}
              testID="export-making"
            >
              <ActivityIndicator size="large" color={theme.c.accentFill} />
              <Text tone="muted">{t("export.making")}</Text>
            </View>
          )}
        </View>
      </View>
    </Screen>
  );
}
