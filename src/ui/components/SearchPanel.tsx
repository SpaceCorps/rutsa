import { Text, useTheme, useWords } from "@obop/ui-native";
import { useEffect } from "react";
import { BackHandler, Pressable, ScrollView, TextInput, View } from "react-native";
import { t } from "../../i18n/index.ts";
import { GROUP_INSET, GROUP_RADIUS, MAP_BUTTON, SHADOW } from "../look.ts";
import type { SearchRow } from "../view/search-view.ts";
import { Icon } from "./icons.tsx";
import { MapButton } from "./MapButton.tsx";

/** The shadow of what lies over the map. */
const OVER_MAP = {
  elevation: 6,
  shadowColor: SHADOW,
  shadowOpacity: 0.2,
  shadowRadius: 8,
  shadowOffset: { width: 0, height: 2 },
} as const;

/**
 * The search of the map, folded (G5): a bar over the top of the map, "Search places", that opens
 * the search (`SearchPanel`) on a tap.
 */
export function SearchBar({ onOpen }: { onOpen: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="search"
      accessibilityLabel={t("search.placeholder")}
      onPress={onOpen}
      testID="search-open"
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: theme.space[2],
        height: MAP_BUTTON,
        paddingHorizontal: GROUP_INSET,
        borderRadius: MAP_BUTTON / 2,
        backgroundColor: theme.c.surface,
        borderWidth: 1,
        borderColor: theme.c.border,
        opacity: pressed ? 0.8 : 1,
        ...OVER_MAP,
      })}
    >
      <Icon name="search" color={theme.c.textMuted} size={18} />
      <Text tone="muted">{t("search.placeholder")}</Text>
    </Pressable>
  );
}

/**
 * The search of the map, open (G5, docs/spec.md 15.4): over the whole map, Back and the field at
 * the top, the keyboard up; under them the rows (the saved places whose name holds the text, then
 * what the geocoder found) and one line on how the search stands. A tap on a row picks it. Back,
 * the round button or the system's, closes the search and leaves the map as it was.
 */
export function SearchPanel({
  typed,
  onType,
  rows,
  note,
  onPick,
  onClose,
  top,
  bottom,
  side,
}: {
  typed: string;
  onType: (text: string) => void;
  rows: readonly SearchRow[];
  /** How the search stands ("Searching…"), `null` when the rows say it all. */
  note: string | null;
  onPick: (row: SearchRow) => void;
  onClose: () => void;
  /** The space kept at the top (the status bar) and at the bottom (the switcher). */
  top: number;
  bottom: number;
  side: { left: number; right: number };
}) {
  const theme = useTheme();
  const words = useWords();

  // The system's Back closes the search, not the app: added after the stack's own listener, this
  // one is asked first.
  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      onClose();
      return true;
    });
    return () => subscription.remove();
  }, [onClose]);

  return (
    <View
      style={{
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        paddingTop: top,
        paddingBottom: bottom,
        paddingLeft: side.left,
        paddingRight: side.right,
        gap: theme.space[3],
        backgroundColor: theme.c.bg,
      }}
      testID="search-panel"
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: theme.space[2] }}>
        <MapButton icon="back" label={words.back} onPress={onClose} testID="search-back" />
        <View
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            height: MAP_BUTTON,
            paddingLeft: GROUP_INSET,
            paddingRight: theme.space[1],
            borderRadius: MAP_BUTTON / 2,
            backgroundColor: theme.c.surface,
            borderWidth: 1,
            borderColor: theme.c.border,
          }}
        >
          <TextInput
            value={typed}
            onChangeText={onType}
            placeholder={t("search.placeholder")}
            placeholderTextColor={theme.c.textSubtle}
            accessibilityLabel={t("search.placeholder")}
            autoFocus
            autoCorrect={false}
            returnKeyType="search"
            maxFontSizeMultiplier={2}
            style={{ flex: 1, fontSize: theme.fontSize.md, color: theme.c.text, padding: 0 }}
            testID="search-field"
          />
          {typed === "" ? null : (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("search.clear")}
              onPress={() => onType("")}
              hitSlop={6}
              testID="search-clear"
              style={{
                width: 32,
                height: 32,
                borderRadius: 16,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: theme.c.surface3,
              }}
            >
              <Icon name="close" color={theme.c.text} size={14} />
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ gap: theme.space[3] }}
      >
        {rows.length === 0 ? null : (
          <View
            style={{
              borderRadius: GROUP_RADIUS,
              backgroundColor: theme.c.surface,
              overflow: "hidden",
            }}
          >
            {rows.map((row, i) => (
              <Pressable
                key={row.key}
                accessibilityRole="button"
                onPress={() => onPick(row)}
                testID={`search-row-${i}`}
                style={({ pressed }) => ({
                  flexDirection: "row",
                  alignItems: "center",
                  gap: theme.space[3],
                  paddingHorizontal: GROUP_INSET,
                  paddingVertical: theme.space[3],
                  borderTopWidth: i === 0 ? 0 : 1,
                  borderTopColor: theme.c.border,
                  backgroundColor: pressed ? theme.c.surface3 : "transparent",
                })}
              >
                <Icon
                  name={row.kind === "place" ? "map" : "search"}
                  color={theme.c.textMuted}
                  size={18}
                />
                <View style={{ flex: 1, gap: 2 }}>
                  <Text numberOfLines={1}>{row.title}</Text>
                  {row.subtitle === "" ? null : (
                    <Text variant="caption" tone="muted" numberOfLines={2}>
                      {row.subtitle}
                    </Text>
                  )}
                </View>
              </Pressable>
            ))}
          </View>
        )}
        {note === null ? null : (
          <Text tone="muted" testID="search-note">
            {note}
          </Text>
        )}
      </ScrollView>
    </View>
  );
}
