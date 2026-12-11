import { useTheme } from "@obop/ui-native";
import { Text as PlainText, View } from "react-native";
import { t } from "../../i18n/index.ts";
import { InlineText } from "../components/InlineText.tsx";

/** The parts of a duration as typed; an empty part is 0. */
export type DurationParts = { hours: string; minutes: string; seconds: string };

const PARTS = ["hours", "minutes", "seconds"] as const;

/**
 * How long a trip added by hand took, in the place of the big time of its card: hours, minutes and
 * seconds, each typed in place; an empty part is a grey "00" ("0" for the hours), the colons black.
 */
export function DurationInput({
  parts,
  onChange,
}: {
  parts: DurationParts;
  onChange: (part: keyof DurationParts, text: string) => void;
}) {
  const theme = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }} testID="manual-duration">
      {PARTS.map((part, i) => (
        <View key={part} style={{ flexDirection: "row", alignItems: "center" }}>
          {i > 0 ? (
            // The font of the fields, with no line height either, so the colons stand on the line
            // of the digits, typed or not.
            <PlainText
              style={{
                fontSize: theme.fontSize["4xl"],
                fontWeight: theme.fontWeight.bold,
                color: theme.c.text,
              }}
            >
              :
            </PlainText>
          ) : null}
          <InlineText
            value={parts[part] === "" ? null : parts[part]}
            placeholder={part === "hours" ? "0" : "00"}
            label={t(`duration.part.${part}`)}
            onChange={(text) => onChange(part, text)}
            keyboardType="number-pad"
            look="display"
            maxLength={2}
            testID={`manual-duration-${part}`}
          />
        </View>
      ))}
    </View>
  );
}
