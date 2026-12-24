import { Text, useTheme } from "@obop/ui-native";
import { useEffect, useRef, useState } from "react";
import { Animated, Pressable, View, type LayoutChangeEvent } from "react-native";
import { GROUP_INSET, SHADOW } from "../look.ts";
import type { LngLat } from "../view/map-route.ts";
import {
  clamp,
  screenPoint,
  type MapFrame,
  type MapView,
  type ViewFeed,
} from "../view/map-screen.ts";
import { Pin, PIN, PIN_HEIGHT } from "./MapBubble.tsx";

/** One button of the card. */
export interface CalloutAction {
  label: string;
  onPress: () => void;
  /** Delete place: in the red of a deletion. */
  danger?: boolean;
  testID?: string;
}

/** The widest the card stands, in dp, and how far it keeps from the edges of the screen. */
const CARD_WIDTH = 340;
const EDGE = 12;

/** The space between the card and the head of the pin under it, in dp. */
const GAP = 8;

/** How high a saved place's own dot stands over its place, under the card without a pin, in dp. */
const DOT_ROOM = 8;

/** The rounding of the card and of its buttons, in dp. */
const CARD_RADIUS = 22;
const ACTION_HEIGHT = 40;

/**
 * A place picked on the map (G4, M3b): the pin on the place and over it a card with what was picked
 * (a dropped pin's address, a search result, a saved place's name) and its buttons in one row. Both
 * stay on the place while the map moves (`view`, `view/map-screen.ts`): a view of the screen over
 * the map, not one MapLibre draws, since on Android MapLibre draws those once, moves them without a
 * tap and plays no animation in them. The pin falls onto the map when it comes; the card keeps from
 * the edges of the screen, the pin stays on its place; both go off the screen with it. `bare`: the
 * pin alone, while its name is typed over the top. `pin` false: a saved place, whose own dot on the
 * map marks it, has the card alone over the dot.
 */
export function MapCallout({
  at,
  view,
  inset,
  title,
  subtitle = null,
  actions,
  bare = false,
  pin: withPin = true,
  testID,
}: {
  at: LngLat;
  view: ViewFeed;
  /** The space the map keeps at its top and bottom (`RutsaMap`'s `inset`). */
  inset: MapFrame["inset"];
  title: string;
  /** Under the title: the address of a pin or a search result (G5), `null` for none. */
  subtitle?: string | null;
  actions: readonly CalloutAction[];
  bare?: boolean;
  pin?: boolean;
  testID?: string;
}) {
  const theme = useTheme();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [card, setCard] = useState<{ width: number; height: number } | null>(null);
  const pin = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const box = useRef(new Animated.ValueXY({ x: 0, y: 0 })).current;
  const [seen, setSeen] = useState(view.get() !== null);

  const [lon, lat] = at;
  const top = inset.top;
  const bottom = inset.bottom;
  useEffect(() => {
    if (size === null) return;
    const frame: MapFrame = { ...size, inset: { top, bottom } };
    const place = (current: MapView) => {
      const p = screenPoint([lon, lat], current, frame);
      pin.setValue({ x: p.x - PIN / 2, y: p.y - PIN_HEIGHT });
      if (card !== null) {
        box.setValue({
          x: clamp(p.x - card.width / 2, EDGE, size.width - EDGE - card.width),
          y: p.y - (withPin ? PIN_HEIGHT : DOT_ROOM) - GAP - card.height,
        });
      }
    };
    const now = view.get();
    if (now !== null) {
      place(now);
      setSeen(true);
    }
    return view.subscribe((next) => {
      place(next);
      setSeen(true);
    });
  }, [view, size, card, lon, lat, top, bottom, pin, box, withPin]);

  const measure = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setSize((old) => (old?.width === width && old.height === height ? old : { width, height }));
  };
  const measureCard = (event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setCard((old) => (old?.width === width && old.height === height ? old : { width, height }));
  };

  return (
    <View
      pointerEvents="box-none"
      onLayout={measure}
      style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, overflow: "hidden" }}
      testID={testID}
    >
      {size === null ? null : (
        <>
          {withPin ? (
            <Animated.View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                opacity: seen ? 1 : 0,
                transform: pin.getTranslateTransform(),
              }}
            >
              {/* A new place, a new pin: it falls again. */}
              <Pin key={`${lon},${lat}`} drop />
            </Animated.View>
          ) : null}
          {bare ? null : (
            <Animated.View
              onLayout={measureCard}
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                width: Math.min(CARD_WIDTH, size.width - 2 * EDGE),
                // Unseen until it is measured and placed: its first frame would stand at the corner.
                opacity: seen && card !== null ? 1 : 0,
                transform: box.getTranslateTransform(),
                gap: theme.space[3],
                padding: GROUP_INSET / 2 + theme.space[1],
                borderRadius: CARD_RADIUS,
                backgroundColor: theme.c.surface,
                borderWidth: 1,
                borderColor: theme.c.border,
                elevation: 8,
                shadowColor: SHADOW,
                shadowOpacity: 0.3,
                shadowRadius: 12,
                shadowOffset: { width: 0, height: 4 },
              }}
              testID={testID === undefined ? undefined : `${testID}-card`}
            >
              <View style={{ gap: 2, paddingHorizontal: theme.space[1] }}>
                <Text variant="heading" numberOfLines={1}>
                  {title}
                </Text>
                {subtitle === null ? null : (
                  <Text variant="caption" tone="muted" numberOfLines={1} testID="picked-address">
                    {subtitle}
                  </Text>
                )}
              </View>
              <View style={{ flexDirection: "row", gap: theme.space[2] }}>
                {actions.map((action) => (
                  <Pressable
                    key={action.label}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                    onPress={action.onPress}
                    android_ripple={{ color: theme.c.accentSoft }}
                    style={({ pressed }) => ({
                      flex: 1,
                      minHeight: ACTION_HEIGHT,
                      paddingHorizontal: theme.space[2],
                      borderRadius: ACTION_HEIGHT / 2,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: theme.c.surface2,
                      opacity: pressed ? 0.85 : 1,
                    })}
                    {...(action.testID === undefined ? {} : { testID: action.testID })}
                  >
                    <Text
                      variant="label"
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      {...(action.danger ? { tone: "danger" as const } : {})}
                    >
                      {action.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Animated.View>
          )}
        </>
      )}
    </View>
  );
}
