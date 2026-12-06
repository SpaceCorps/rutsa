import { Button, Text, useTheme } from "@obop/ui-native";
import { View } from "react-native";
import { GROUP_INSET, GROUP_RADIUS, SHADOW } from "../look.ts";

/** One button of the card. */
export interface BubbleAction {
  label: string;
  onPress: () => void;
  /** Delete place: in the red of a deletion. */
  danger?: boolean;
  testID?: string;
}

/**
 * The buttons of what a long press or a tap picked on the map (G4): a card over the bottom of the
 * map, with what was picked (a saved place's name, or a dropped pin) and its buttons. On Android
 * MapLibre gives no tap to the views it draws at a place (`ViewAnnotation`), so the pin on the map
 * only shows where, and its buttons are here, where a tap and a screen reader reach them.
 */
export function PickedCard({
  title,
  subtitle = null,
  rows,
  testID,
}: {
  title: string;
  /** Under the title: the address of a pin or a search result (G5), `null` for none. */
  subtitle?: string | null;
  /** The buttons, row by row: From here and To here side by side, Save or Delete place under them. */
  rows: readonly (readonly BubbleAction[])[];
  testID?: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={{
        gap: theme.space[3],
        padding: GROUP_INSET,
        borderRadius: GROUP_RADIUS,
        backgroundColor: theme.c.surface,
        borderWidth: 1,
        borderColor: theme.c.border,
        elevation: 8,
        shadowColor: SHADOW,
        shadowOpacity: 0.25,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 2 },
      }}
      testID={testID}
    >
      <View style={{ gap: theme.space[1] }}>
        <Text variant="title" numberOfLines={1}>
          {title}
        </Text>
        {subtitle === null ? null : (
          <Text tone="muted" numberOfLines={2} testID="picked-address">
            {subtitle}
          </Text>
        )}
      </View>
      {rows.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: theme.space[3] }}>
          {row.map((action) => (
            <View key={action.label} style={{ flex: 1 }}>
              <Button
                label={action.label}
                variant={action.danger ? "danger" : "secondary"}
                onPress={action.onPress}
                {...(action.testID === undefined ? {} : { testID: action.testID })}
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
