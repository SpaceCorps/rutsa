import { Button, Text } from "@obop/ui-native";
import { t } from "../../i18n/index.ts";
import { Screen } from "../components/Screen.tsx";

/**
 * What leaves the phone, said once before anything does (issue #10): shown on the first start in
 * place of the tabs, so the map has loaded no tile and no search was possible before it, and again
 * when its text changes (`NETWORK_NOTICE_VERSION`). The trips stay on the phone; the tile server
 * sees the areas the map shows, which lie along a trip while the map follows it or shows its
 * route; a search sends the text and the middle of the map to about 1 km. The explanation of the
 * location before the system's dialog (`Permissions.tsx`) stays where it is.
 */
export function NetworkNotice({ onRead }: { onRead: () => void }) {
  return (
    <Screen
      title={t("notice.title")}
      footerBare
      footer={<Button label={t("notice.continue")} onPress={onRead} testID="notice-continue" />}
    >
      <Text testID="notice-trips">{t("notice.body.trips")}</Text>
      <Text>{t("notice.body.tiles")}</Text>
      <Text>{t("notice.body.search")}</Text>
      <Text>{t("notice.body.rest")}</Text>
    </Screen>
  );
}
