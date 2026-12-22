import { Text, useTheme } from "@obop/ui-native";
import { Pressable, View } from "react-native";
import { t } from "../../i18n/index.ts";
import { GROUP_INSET, SHADOW } from "../look.ts";
import { Icon } from "./icons.tsx";

/**
 * The bar over the map while a route is marked for the next trip (G4b): "From: Office → To: Point
 * on map · 2.1 km", under it how far from From a trip that records began, and a cross that drops
 * the route.
 */
export function PlanBar({
  text,
  note = null,
  onClose,
}: {
  text: string;
  note?: string | null;
  onClose: () => void;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[2],
        paddingLeft: GROUP_INSET,
        paddingRight: theme.space[2],
        paddingVertical: theme.space[2],
        borderRadius: 22,
        backgroundColor: theme.c.surface,
        borderWidth: 1,
        borderColor: theme.c.border,
        elevation: 6,
        shadowColor: SHADOW,
        shadowOpacity: 0.2,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 2 },
      }}
      testID="plan-bar"
    >
      <View style={{ flex: 1 }}>
        <Text variant="body" numberOfLines={2} testID="plan-text">
          {text}
        </Text>
        {note === null ? null : (
          <Text tone="muted" testID="plan-away">
            {note}
          </Text>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("plan.clear")}
        onPress={onClose}
        hitSlop={6}
        testID="plan-clear"
        style={({ pressed }) => ({
          width: 32,
          height: 32,
          borderRadius: 16,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.c.surface3,
          opacity: pressed ? 0.7 : 1,
        })}
      >
        <Icon name="close" color={theme.c.text} size={14} />
      </Pressable>
    </View>
  );
}
