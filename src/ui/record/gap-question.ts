import { Alert } from "react-native";
import type { Gap } from "../../core/gaps.ts";
import { formatKm, phoneTimeZone } from "../../core/present.ts";
import { LANGUAGE, t } from "../../i18n/index.ts";
import { answerGap } from "../../native/actions.ts";
import { gapTimes } from "../view/gap-view.ts";

/**
 * The question of a gap in a recording (G6, docs/spec.md 15.4), in a dialog of the system: when
 * the recording stopped, how far it is in a straight line, and that its km are not counted unless
 * the way is marked. Asked when the driver taps Decide on the banner of the map or of the trip's
 * screen, or the row of the gap there (also to change an answer), and once after Stop while one is
 * not answered; never by itself while the car may be driven. Later leaves it as it is; Don't count
 * answers it (`answerGap`), and `onAnswered` hides it at once, before the screens read the gaps
 * again; Mark the way (G6b) opens the map of its way (`onMark`), where Save answers it.
 */
export function askGap(
  tripId: string,
  gap: Gap,
  then: { onAnswered?: (seq: number) => void; onMark: (seq: number) => void },
): void {
  const times = gapTimes(gap, LANGUAGE, phoneTimeZone());
  Alert.alert(
    t("gap.title", { times }),
    t("gap.message", { distance: formatKm(gap.metres, LANGUAGE) }),
    [
      { text: t("gap.later"), style: "cancel" },
      {
        text: t("gap.skip"),
        onPress: () => {
          answerGap(tripId, gap.seq, "skip").then(
            () => then.onAnswered?.(gap.seq),
            () => Alert.alert(t("gap.failed")),
          );
        },
      },
      { text: t("gap.mark"), onPress: () => then.onMark(gap.seq) },
    ],
  );
}
