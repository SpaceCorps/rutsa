import { Button, Field, Text, useTheme } from "@obop/ui-native";
import { useState } from "react";
import { View } from "react-native";
import { PLACE_NAME_MAX } from "../../core/places.ts";
import { t } from "../../i18n/index.ts";
import { GROUP_INSET, GROUP_RADIUS, SHADOW } from "../look.ts";

/**
 * The card that asks for the name of a place picked on the map (G4): a field, Save and Cancel.
 * What stands in the way of a name (empty, too long, taken) is said under the field by the screen,
 * from the answer of the store (`error`).
 */
export function PlaceNamer({
  initial = "",
  error,
  busy,
  onSave,
  onCancel,
}: {
  /** The name the field starts with: a search result's (G5); empty for a pin. */
  initial?: string;
  /** Why the name was not taken, under the field; `null` while there is nothing to say. */
  error: string | null;
  /** Saving: the buttons wait. */
  busy: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const theme = useTheme();
  const [name, setName] = useState(initial);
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
      testID="place-namer"
    >
      <Text variant="title">{t("place.name.title")}</Text>
      <Field
        label={t("place.name.title")}
        value={name}
        onChangeText={setName}
        placeholder={t("place.name.placeholder")}
        maxLength={PLACE_NAME_MAX}
        autoCapitalize="words"
        returnKeyType="done"
        onSubmitEditing={() => onSave(name)}
        {...(error === null ? {} : { error })}
        testID="place-name"
      />
      <View style={{ flexDirection: "row", gap: theme.space[3] }}>
        <View style={{ flex: 1 }}>
          <Button label={t("common.cancel")} variant="secondary" onPress={onCancel} />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            label={t("common.save")}
            onPress={() => onSave(name)}
            busy={busy}
            testID="place-save"
          />
        </View>
      </View>
    </View>
  );
}
