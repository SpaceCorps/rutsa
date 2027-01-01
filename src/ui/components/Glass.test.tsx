import { isValidElement, type ReactElement } from "react";
import { describe, expect, test, vi } from "vite-plus/test";

/**
 * The glass without a renderer: the component is called as a function and the element it returns is
 * read. React Native, the theme and `expo-glass-effect` are stand-ins; `platform` says which phone.
 */
const platform = vi.hoisted(() => ({ os: "android", glass: false }));
vi.mock("react-native", () => ({
  Platform: {
    get OS() {
      return platform.os;
    },
  },
  View: function View() {
    return null;
  },
}));
vi.mock("expo-glass-effect", () => ({
  GlassView: function GlassView() {
    return null;
  },
  isLiquidGlassAvailable: () => platform.glass,
}));
vi.mock("@obop/ui-native", () => ({ useTheme: () => ({ mode: "dark" }) }));

type Props = Record<string, unknown>;
const flat = (style: unknown): Props =>
  Array.isArray(style)
    ? Object.assign({}, ...style.map(flat))
    : style && typeof style === "object"
      ? (style as Props)
      : {};

async function load(os: string, glass: boolean) {
  platform.os = os;
  platform.glass = glass;
  vi.resetModules();
  return await import("./Glass.tsx");
}

const shadow = { shadowOpacity: 0.15, elevation: 8 };

describe("a surface over the screen", () => {
  test("is the plain surface with its fill, line and shadow on Android", async () => {
    const { Glass, LIQUID_GLASS } = await load("android", false);
    expect(LIQUID_GLASS).toBe(false);
    const out = Glass({ fill: "#111", line: "#222", shadow, style: { borderRadius: 28 } });
    expect(isValidElement(out)).toBe(true);
    const element = out as ReactElement<Props>;
    expect((element.type as { name: string }).name).toBe("View");
    expect(flat(element.props.style)).toMatchObject({
      borderRadius: 28,
      backgroundColor: "#111",
      borderWidth: 1,
      borderColor: "#222",
      shadowOpacity: 0.15,
    });
  });

  test("is the plain surface on an iOS without Liquid Glass", async () => {
    const { Glass, LIQUID_GLASS } = await load("ios", false);
    expect(LIQUID_GLASS).toBe(false);
    const element = Glass({ fill: "#111" }) as ReactElement<Props>;
    expect((element.type as { name: string }).name).toBe("View");
  });

  test("is glass on iOS 26, of the theme's mode, with neither fill, line nor shadow", async () => {
    const { Glass, LIQUID_GLASS } = await load("ios", true);
    expect(LIQUID_GLASS).toBe(true);
    const element = Glass({
      fill: "#111",
      line: "#222",
      shadow,
      interactive: true,
      style: { borderRadius: 28 },
    }) as ReactElement<Props>;
    expect((element.type as { name: string }).name).toBe("GlassView");
    expect(element.props).toMatchObject({
      glassEffectStyle: "regular",
      colorScheme: "dark",
      isInteractive: true,
    });
    const style = flat(element.props.style);
    expect(style).toEqual({ borderRadius: 28 });
  });
});
