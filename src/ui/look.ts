import { PixelRatio } from "react-native";
import type { PictureColours } from "./view/map-picture.ts";
import type { MapPalette } from "./view/map-style.ts";
import type { DocumentPalette } from "./view/trip-document.ts";

/**
 * The look of Rutsa in one place: the colours the palette of `@obop/ui-native` does not have (the
 * system colours of iOS that the recording and the states use) and the sizes that more than one
 * component or screen shares. A size that one component alone uses stays next to it (the parts of
 * the switcher in `components/TabBar.tsx`).
 *
 * The app is dark (`App.tsx`), and these colours are those of the dark theme. The light theme of
 * stage 2 changes them here: a colour that differs by theme becomes a value of the theme's mode.
 */

// The colours.

/**
 * The red of recording: the circle and the square of the round button, a small Stop and the dot of
 * Recording.
 */
export const RECORD_RED = "#ff3b30";

/**
 * Delete trip: the red of recording at 80 % over the dark ground of the screens, as bright to the
 * eye as the square of Stop on its grey disc.
 */
export const DELETE_RED = "#cf3229";

/** The light ring round the round buttons of a recording, big and small. */
export const RING = "rgba(255, 255, 255, 0.4)";

/** The symbols of the round buttons of a recording: white in both themes. */
export const ON_FILL = "#ffffff";

/** The shadow under the switcher. */
export const SHADOW = "#000000";

/**
 * The dots of the states but Recording (which has the red of recording), brighter than the soft
 * colours of the theme, so they stand out on the dark card: the system colours of iOS in the dark.
 */
export const DOT_NEW = "#ffd60a";
export const DOT_ENDED = "#30d158";
export const DOT_PAUSED = "#c7c7cc";

/**
 * The colours of the map (`view/map-style.ts`), in the dark: a neutral dark ground a little lighter
 * than the screens' own, so the panels over the map stand apart from it; the roads clearly lighter
 * than the ground so they read first (M3b), with a near-black edge; motorways and trunk roads in a
 * bright amber as on the maps people know; water a clear blue and parks a full green. The map the
 * app shows while the app is dark.
 */
export const MAP_DARK: MapPalette = {
  land: "#17181b",
  urban: "#1c1e22",
  park: "#1d4129",
  wood: "#193824",
  water: "#123d63",
  building: "#2c2f36",
  aeroway: "#25272c",
  road: "#4b4f58",
  roadMajor: "#6d727d",
  highway: "#e0a24a",
  highwayCasing: "#7a5420",
  roadCasing: "#0b0c0e",
  path: "#4e525b",
  rail: "#4d515a",
  boundary: "#80838d",
  label: "#f3f4f6",
  roadLabel: "#b5b9c1",
  waterLabel: "#7cb6e2",
  labelHalo: "#17181b",
};

/**
 * What Rutsa draws over the map is one family (M3b): the route of a trip, a route marked by hand, its
 * start and its end, a saved place and a dropped pin, all in the purple of the app (`accentFill` of
 * the dark theme, the colour of the header's filled buttons), each with a dark ring of the screens'
 * own ground. The red of recording stays on the recording alone.
 */
export const MAP_ROUTE = "#8c64f7";

/**
 * The dark ring round what is drawn over the map and the edge of a route's line: the ground of the
 * screens, so a dot reads over a road and over the route, and a hollow start is dark inside.
 */
export const MAP_RING = "#0a0c11";

/** A pause of a route on the map, thin and dashed: it counts for nothing. */
export const MAP_PAUSE = "#8e8e93";

/** A saved place on the map, its dot and its name (G4), and a dropped pin: the purple of a route. */
export const MAP_PLACE = MAP_ROUTE;

/** The phone's position on the map: the blue of iOS in the dark, as maps mark "you are here". */
export const MAP_ME = "#0a84ff";

/**
 * The same map in the light, for the light theme of stage 2 (the choice in Profile): a pale
 * ground, white streets with a grey edge, yellow motorways, light blue water and green parks.
 */
export const MAP_LIGHT: MapPalette = {
  land: "#f5f4f1",
  urban: "#eeedea",
  park: "#cdeac0",
  wood: "#bfe0b1",
  water: "#aad3f2",
  building: "#e3e1dd",
  aeroway: "#e6e4e0",
  road: "#ffffff",
  roadMajor: "#ffffff",
  highway: "#fcd977",
  highwayCasing: "#e4b54d",
  roadCasing: "#d6d3ce",
  path: "#c9c6bf",
  rail: "#b8b5b0",
  boundary: "#9e9aa6",
  label: "#3c4043",
  roadLabel: "#5f6368",
  waterLabel: "#3f78a8",
  labelHalo: "#ffffff",
};

/**
 * The colours of a trip's PDF (`view/trip-document.ts`): printed on white whatever the theme, in
 * the purple of the app (that of the light theme, which reads on paper), the route in that purple as
 * on the map (M3b), and a grey ground round the page in its preview.
 */
export const DOCUMENT: DocumentPalette = {
  paper: "#ffffff",
  ink: "#111318",
  muted: "#5f6673",
  line: "#e3e5ea",
  soft: "#f4f5f8",
  grid: "#e9ebf0",
  accent: "#6d3fd0",
  route: "#6d3fd0",
  backdrop: "#2c2c2e",
  shadow: "rgba(0, 0, 0, 0.45)",
};

/**
 * The map in a trip's PDF (`view/map-picture.ts`): the light map, which reads on paper, and the
 * route over it in the colours of the page, its ring the white of the paper.
 */
export const DOCUMENT_MAP: MapPalette = MAP_LIGHT;
export const DOCUMENT_ROUTE: PictureColours = {
  route: DOCUMENT.route,
  ring: DOCUMENT.paper,
  pause: MAP_PAUSE,
};

// The sizes, in dp.

/**
 * The rounding of a card (the trip's screen, Manual add, Statistics, the lists), as the groups of
 * iOS Settings: that of the switcher with the record widget (`components/TabBar.tsx`).
 */
export const GROUP_RADIUS = 28;

/** The distance of the words of a card from its sides: that of the record widget. */
export const GROUP_INSET = 22;

/**
 * The thickness of the line between two rows of a card: a whole number of pixels, so every line is
 * as thick (1 dp is 2.625 pixels on many phones, drawn as 2 or 3 by where it falls).
 */
export const GROUP_LINE = PixelRatio.roundToNearestPixel(1);

/** The diameter of the big round button of a recording (Start, Stop, Resume). */
export const ROUND_SIZE = 72;

/** The size of a small round button of a recording; two and their gap are as high as the big one. */
export const ROUND_ICON_SIZE = 32;

/** The height of a button of the header, and so of the header. */
export const HEADER_BUTTON = 40;

/** The width of a menu under a button of the header (`components/Menu.tsx`). */
export const MENU_WIDTH = 224;

/** The rounding of that menu, as the menus of iOS. */
export const MENU_RADIUS = 14;

/** The diameter of a round button over the map (Show my location). */
export const MAP_BUTTON = 44;

/** The thickness of the line round the switcher. */
export const TAB_BAR_LINE = 1;

/**
 * The place of the tab shown, on Liquid Glass (M3c): a light pill in the glass, as in the tab bars
 * of iOS 26, where the colour of the screen would be a dark hole.
 */
export const GLASS_SELECTED = "rgba(255, 255, 255, 0.14)";
