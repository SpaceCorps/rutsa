import { View } from "react-native";

/**
 * The few symbols of the app, drawn with views: the round buttons of the header, the switcher at
 * the bottom and the small round buttons of a recording (Pause, Stop, Restart). No font of icons and no SVG, so no package to add.
 */
export type IconName =
  | "back"
  | "close"
  | "sort"
  | "search"
  | "check"
  | "plus"
  | "trash"
  | "person"
  | "list"
  | "map"
  | "locate"
  | "pause"
  | "stop"
  | "restart"
  | "forward"
  | "more"
  | "share"
  | "pencil"
  | "document";

const STROKE = 2.5;

/** A bar of the stroke's width, centred in the icon and turned by `deg`. */
function Bar({ length, color, deg }: { length: number; color: string; deg: number }) {
  return (
    <View
      style={{
        position: "absolute",
        width: length,
        height: STROKE,
        borderRadius: STROKE / 2,
        backgroundColor: color,
        transform: [{ rotate: `${deg}deg` }],
      }}
    />
  );
}

export function Icon({ name, color, size = 22 }: { name: IconName; color: string; size?: number }) {
  const unit = size / 22;
  const box = {
    width: size,
    height: size,
    alignItems: "center",
    justifyContent: "center",
  } as const;
  switch (name) {
    case "back":
      return (
        <View style={box}>
          <View
            style={{
              width: 11 * unit,
              height: 11 * unit,
              marginLeft: 4 * unit,
              borderLeftWidth: STROKE,
              borderBottomWidth: STROKE,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </View>
      );
    case "forward":
      // The arrow of a row that opens its page, as in iOS: Back turned the other way.
      return (
        <View style={box}>
          <View
            style={{
              width: 11 * unit,
              height: 11 * unit,
              marginRight: 4 * unit,
              borderRightWidth: STROKE,
              borderTopWidth: STROKE,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </View>
      );
    case "close":
      return (
        <View style={box}>
          <Bar length={18 * unit} color={color} deg={45} />
          <Bar length={18 * unit} color={color} deg={-45} />
        </View>
      );
    case "sort":
      // Three lines, each shorter than the one above, as the sort of Telegram's contacts.
      return (
        <View style={[box, { gap: 4 * unit }]}>
          {[18, 13, 8].map((length) => (
            <View
              key={length}
              style={{
                width: length * unit,
                height: 2,
                borderRadius: 1,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
    case "search":
      return (
        <View style={box}>
          <View
            style={{
              position: "absolute",
              top: 2 * unit,
              left: 2 * unit,
              width: 13 * unit,
              height: 13 * unit,
              borderRadius: 7 * unit,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              // From the ring's edge at the bottom right, outwards.
              top: 14.6 * unit,
              left: 12.1 * unit,
              width: 7 * unit,
              height: 2,
              borderRadius: 1,
              backgroundColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </View>
      );
    case "check":
      return (
        <View style={box}>
          <View
            style={{
              width: 8 * unit,
              height: 15 * unit,
              marginTop: -4 * unit,
              borderRightWidth: STROKE,
              borderBottomWidth: STROKE,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </View>
      );
    case "plus":
      return (
        <View style={box}>
          <Bar length={18 * unit} color={color} deg={0} />
          <Bar length={18 * unit} color={color} deg={90} />
        </View>
      );
    case "trash":
      return (
        <View style={[box, { justifyContent: "flex-start", paddingTop: 1 * unit }]}>
          <View
            style={{
              width: 6 * unit,
              height: 3 * unit,
              borderWidth: 2,
              borderBottomWidth: 0,
              borderColor: color,
              borderTopLeftRadius: 1,
              borderTopRightRadius: 1,
            }}
          />
          <View
            style={{ width: 17 * unit, height: STROKE, borderRadius: 1, backgroundColor: color }}
          />
          <View
            style={{
              width: 12 * unit,
              height: 13 * unit,
              marginTop: 1 * unit,
              borderWidth: STROKE,
              borderTopWidth: 0,
              borderColor: color,
              borderBottomLeftRadius: 3 * unit,
              borderBottomRightRadius: 3 * unit,
            }}
          />
        </View>
      );
    case "person":
      return (
        <View style={[box, { justifyContent: "space-between", paddingVertical: 1 * unit }]}>
          <View
            style={{
              width: 9 * unit,
              height: 9 * unit,
              borderRadius: 5 * unit,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          <View
            style={{
              width: 17 * unit,
              height: 8 * unit,
              borderWidth: 2,
              borderBottomWidth: 0,
              borderColor: color,
              borderTopLeftRadius: 9 * unit,
              borderTopRightRadius: 9 * unit,
            }}
          />
        </View>
      );
    case "list":
      // Three rows, each a dot and a line, as a list of iOS.
      return (
        <View style={[box, { gap: 4.5 * unit }]}>
          {[0, 1, 2].map((row) => (
            <View key={row} style={{ flexDirection: "row", alignItems: "center", gap: 3.5 * unit }}>
              <View
                style={{
                  width: 3.5 * unit,
                  height: 3.5 * unit,
                  borderRadius: 1.75 * unit,
                  backgroundColor: color,
                }}
              />
              <View
                style={{
                  width: 13 * unit,
                  height: STROKE,
                  borderRadius: STROKE / 2,
                  backgroundColor: color,
                }}
              />
            </View>
          ))}
        </View>
      );
    case "map":
      // A pin: a drop with its point down (a square rounded at three corners, turned), a dot in it.
      return (
        <View style={box}>
          <View
            style={{
              // As tall as the other symbols of the tabs (M3a): from its round top to its point.
              position: "absolute",
              top: 1.4 * unit,
              width: 16 * unit,
              height: 16 * unit,
              borderTopLeftRadius: 8 * unit,
              borderTopRightRadius: 8 * unit,
              borderBottomLeftRadius: 8 * unit,
              borderWidth: 2,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 7.1 * unit,
              width: 4.5 * unit,
              height: 4.5 * unit,
              borderRadius: 2.25 * unit,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case "locate":
      // A crosshair: a ring, a dot in it, and a short line out of it at each side.
      return (
        <View style={box}>
          <View
            style={{
              position: "absolute",
              width: 14 * unit,
              height: 14 * unit,
              borderRadius: 7 * unit,
              borderWidth: 2,
              borderColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              width: 5 * unit,
              height: 5 * unit,
              borderRadius: 2.5 * unit,
              backgroundColor: color,
            }}
          />
          {[
            { top: 0, left: 10 * unit, width: 2, height: 4 * unit },
            { bottom: 0, left: 10 * unit, width: 2, height: 4 * unit },
            { left: 0, top: 10 * unit, width: 4 * unit, height: 2 },
            { right: 0, top: 10 * unit, width: 4 * unit, height: 2 },
          ].map((tick, i) => (
            <View key={i} style={{ position: "absolute", backgroundColor: color, ...tick }} />
          ))}
        </View>
      );
    case "pause":
      // Two upright bars.
      return (
        <View style={[box, { flexDirection: "row", gap: 4 * unit }]}>
          {[0, 1].map((bar) => (
            <View
              key={bar}
              style={{
                width: 3.5 * unit,
                height: 13 * unit,
                borderRadius: 1,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
    case "stop":
      // A square.
      return (
        <View style={box}>
          <View
            style={{ width: 11 * unit, height: 11 * unit, borderRadius: 2, backgroundColor: color }}
          />
        </View>
      );
    case "more":
      // Three dots in a row, as the menu of iOS.
      return (
        <View style={[box, { flexDirection: "row", gap: 3 * unit }]}>
          {[0, 1, 2].map((dot) => (
            <View
              key={dot}
              style={{
                width: 4 * unit,
                height: 4 * unit,
                borderRadius: 2 * unit,
                backgroundColor: color,
              }}
            />
          ))}
        </View>
      );
    case "share":
      // A tray open at its top with an arrow going up out of it, as Share of iOS.
      return (
        <View style={box}>
          <View
            style={{
              position: "absolute",
              bottom: 1 * unit,
              width: 15 * unit,
              height: 10 * unit,
              borderWidth: 2,
              borderTopWidth: 0,
              borderColor: color,
              borderBottomLeftRadius: 3 * unit,
              borderBottomRightRadius: 3 * unit,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 1 * unit,
              width: 2,
              height: 13 * unit,
              backgroundColor: color,
            }}
          />
          <View
            style={{
              position: "absolute",
              top: 1.5 * unit,
              width: 7 * unit,
              height: 7 * unit,
              borderLeftWidth: 2,
              borderTopWidth: 2,
              borderColor: color,
              transform: [{ rotate: "45deg" }],
            }}
          />
        </View>
      );
    case "pencil":
      // A pencil lying from the lower left to the upper right, and the line it draws.
      return (
        <View style={box}>
          <View
            style={{
              position: "absolute",
              top: 1 * unit,
              width: 6 * unit,
              height: 17 * unit,
              borderWidth: 2,
              borderColor: color,
              borderBottomLeftRadius: 3 * unit,
              borderBottomRightRadius: 3 * unit,
              transform: [{ rotate: "45deg" }],
            }}
          />
          <View
            style={{
              position: "absolute",
              bottom: 1 * unit,
              right: 1 * unit,
              width: 8 * unit,
              height: 2,
              backgroundColor: color,
            }}
          />
        </View>
      );
    case "document":
      // A page with three lines of text on it.
      return (
        <View style={box}>
          <View
            style={{
              width: 14 * unit,
              height: 18 * unit,
              borderWidth: 2,
              borderColor: color,
              borderRadius: 3 * unit,
              alignItems: "center",
              justifyContent: "center",
              gap: 2 * unit,
            }}
          >
            {[6, 6, 4].map((length, i) => (
              <View
                key={i}
                style={{
                  width: length * unit,
                  height: 2,
                  alignSelf: "flex-start",
                  marginLeft: 2 * unit,
                  backgroundColor: color,
                }}
              />
            ))}
          </View>
        </View>
      );
    case "restart":
      // A ring open at its upper right, with the head of an arrow at its top, going round.
      return (
        <View style={box}>
          <View
            style={{
              position: "absolute",
              width: 16 * unit,
              height: 16 * unit,
              borderRadius: 8 * unit,
              borderWidth: STROKE,
              borderColor: color,
              borderTopColor: "transparent",
              transform: [{ rotate: "45deg" }],
            }}
          />
          <View
            style={{
              position: "absolute",
              left: 10 * unit,
              top: 0.5 * unit,
              width: 0,
              height: 0,
              borderLeftWidth: 6 * unit,
              borderTopWidth: 4 * unit,
              borderBottomWidth: 4 * unit,
              borderLeftColor: color,
              borderTopColor: "transparent",
              borderBottomColor: "transparent",
            }}
          />
        </View>
      );
  }
}
