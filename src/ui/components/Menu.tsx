import { Text, useTheme } from "@obop/ui-native";
import { Fragment, useEffect, useState, type RefObject } from "react";
import { Modal, Pressable, View, useWindowDimensions, type HostInstance } from "react-native";
import { t } from "../../i18n/index.ts";
import { GROUP_LINE, MENU_RADIUS, MENU_WIDTH, SHADOW } from "../look.ts";
import { Icon, type IconName } from "./icons.tsx";

export interface MenuItem {
  label: string;
  icon: IconName;
  onPress: () => void;
  /** Shown greyed, and a tap does nothing. */
  disabled?: boolean;
  testID?: string;
}

/**
 * A menu that opens under the button it belongs to (the "⋯" of a trip's screen), as the menus of
 * iOS: a card of rows, each a word with its symbol at the right, its right edge under the right edge
 * of the button. A tap on a row closes it and does what the row says; a tap beside it, or Back,
 * only closes it.
 */
export function Menu({
  open,
  anchor,
  items,
  onClose,
  testID,
}: {
  open: boolean;
  /** The button it opens under. */
  anchor: RefObject<HostInstance | null>;
  items: readonly MenuItem[];
  onClose: () => void;
  testID?: string;
}) {
  const theme = useTheme();
  const window = useWindowDimensions();
  // Where the button stands on the screen, read each time the menu opens.
  const [under, setUnder] = useState<{ top: number; right: number } | null>(null);
  useEffect(() => {
    if (!open) {
      setUnder(null);
      return;
    }
    anchor.current?.measureInWindow((x, y, width, height) =>
      setUnder({ top: y + height + theme.space[2], right: window.width - (x + width) }),
    );
  }, [open, anchor, window.width, theme.space]);

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <Pressable
        style={{ flex: 1 }}
        onPress={onClose}
        accessibilityLabel={t("common.close")}
        testID={testID ? `${testID}-outside` : undefined}
      >
        {under === null ? null : (
          <View
            accessibilityRole="menu"
            testID={testID}
            style={{
              position: "absolute",
              top: under.top,
              right: under.right,
              width: MENU_WIDTH,
              borderRadius: MENU_RADIUS,
              backgroundColor: theme.c.surface3,
              borderWidth: GROUP_LINE,
              borderColor: theme.c.border,
              overflow: "hidden",
              shadowColor: SHADOW,
              shadowOpacity: 0.4,
              shadowRadius: 16,
              shadowOffset: { width: 0, height: 6 },
              elevation: 12,
            }}
          >
            {items.map((item, i) => (
              <Fragment key={item.label}>
                {i > 0 ? (
                  <View style={{ height: GROUP_LINE, backgroundColor: theme.c.border }} />
                ) : null}
                <Pressable
                  accessibilityRole="menuitem"
                  accessibilityState={{ disabled: item.disabled === true }}
                  disabled={item.disabled}
                  onPress={() => {
                    onClose();
                    item.onPress();
                  }}
                  testID={item.testID}
                  style={({ pressed }) => ({
                    minHeight: 48,
                    paddingHorizontal: theme.space[4],
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: theme.space[3],
                    opacity: item.disabled ? 0.35 : 1,
                    backgroundColor: pressed ? theme.c.surface2 : "transparent",
                  })}
                >
                  <Text>{item.label}</Text>
                  <Icon name={item.icon} color={theme.c.text} size={20} />
                </Pressable>
              </Fragment>
            ))}
          </View>
        )}
      </Pressable>
    </Modal>
  );
}
