import { useTheme } from "@obop/ui-native";
import { Pressable } from "react-native";
import { MAP_BUTTON, MAP_ME, SHADOW } from "../look.ts";
import { Icon, type IconName } from "./icons.tsx";

/**
 * A round button that lies over the map (G2): Show my location. On the card colour of the screens,
 * with their line and a soft shadow, so it reads over a dark and a light map; big enough for a
 * thumb in a car.
 */
export function MapButton({
  icon,
  label,
  active = false,
  onPress,
  testID,
  size = MAP_BUTTON,
}: {
  icon: IconName;
  /** Said to a screen reader. */
  label: string;
  /** The map does what the button asks already (it follows the phone): the symbol is in the blue of the position. */
  active?: boolean;
  onPress: () => void;
  testID?: string;
  /** Its width and height, in dp; the symbol grows with it. */
  size?: number;
}) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      hitSlop={4}
      testID={testID}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: theme.c.surface,
        borderWidth: 1,
        borderColor: theme.c.border,
        opacity: pressed ? 0.75 : 1,
        elevation: 6,
        shadowColor: SHADOW,
        shadowOpacity: 0.2,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      })}
    >
      <Icon
        name={icon}
        color={active ? MAP_ME : theme.c.text}
        size={Math.round((22 * size) / MAP_BUTTON)}
      />
    </Pressable>
  );
}
