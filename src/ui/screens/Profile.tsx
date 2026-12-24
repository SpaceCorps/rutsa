import { Text, useTheme } from "@obop/ui-native";
import { View } from "react-native";
import { formatKm, phoneTimeZone, totals } from "../../core/present.ts";
import type { TripRepository } from "../../core/repository.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { Screen } from "../components/Screen.tsx";
import { ScreenHeader } from "../components/ScreenHeader.tsx";
import { useNow } from "../hooks/phone.ts";
import { useTrips } from "../hooks/trips.ts";
import { GROUP_INSET, GROUP_RADIUS, HEADER_BUTTON } from "../look.ts";

const AVATAR = 88;

/**
 * The tab Profile: a PLACEHOLDER for stage 2, which puts the driver's profile here with the
 * settings (the lock of BR-35, the export, the theme and the language). Stage 1 has no sign-in:
 * the avatar shows the first letter of "User". Under it the km of today and of this month, moved
 * here from the map (M3a): they leave the open trip out until it ends, and follow the phone's day.
 */
export function Profile({ store }: { store: TripRepository }) {
  const theme = useTheme();
  const name = t("home.user");
  const { trips } = useTrips(store);
  // For the day: Today and This month change with it, not by the second.
  const now = useNow(30_000);
  const sum = totals(trips, now, phoneTimeZone());
  return (
    <Screen
      floatingHeaderHeight={HEADER_BUTTON}
      title={t("tabs.profile")}
      titleSlot={<ScreenHeader title={t("tabs.profile")} />}
    >
      <View style={{ alignItems: "center", gap: theme.space[3], paddingTop: theme.space[5] }}>
        <View
          testID="profile-avatar"
          style={{
            width: AVATAR,
            height: AVATAR,
            borderRadius: AVATAR / 2,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: theme.c.accentSoft,
          }}
        >
          <Text variant="display" tone="accent">
            {name.slice(0, 1).toUpperCase()}
          </Text>
        </View>
        <Text variant="title" testID="profile-name">
          {name}
        </Text>
        <Text tone="muted" testID="profile-later">
          {t("profile.later")}
        </Text>
      </View>
      <View
        testID="statistics"
        style={{
          flexDirection: "row",
          gap: 24,
          marginTop: theme.space[6],
          padding: GROUP_INSET,
          borderRadius: GROUP_RADIUS,
          backgroundColor: theme.c.surface,
        }}
      >
        <View style={{ flex: 1 }}>
          <Text tone="muted">{t("home.today")}</Text>
          <Text variant="title" testID="today-km">
            {formatKm(sum.todayM, LANGUAGE)}
          </Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text tone="muted">{t("home.month")}</Text>
          <Text variant="title" testID="month-km">
            {formatKm(sum.monthM, LANGUAGE)}
          </Text>
        </View>
      </View>
    </Screen>
  );
}
