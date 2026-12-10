import type { SqlDb } from "./sql.ts";

/**
 * What the app remembers about the driver's choices, in the table `meta` of the encrypted file
 * (`schema.ts`, migration 3), so it goes with the trips and is gone when they are erased. A key is
 * one of `SETTING_KEYS`; a value is text.
 *
 * After the meta table of `mileage-app` (`src/core/host-state.ts`), without what serves its host.
 */

/** When the driver read the explanation of the location and went on (`ui/screens/Permissions.tsx`). */
export const DISCLOSURE_ACCEPTED = "disclosure_accepted_at";

/**
 * When the app asked for the notifications of Android 13: it asks once, and the driver's answer
 * stands (a second dialog after a refusal is not shown; the settings change it).
 */
export const NOTIFICATIONS_ASKED = "notifications_asked_at";

/**
 * When the note on keeping the app running (the guide of the permissions) was shown: once before
 * the first trip, also when location was allowed on the way to the map, which does not show it
 * (issue #13).
 */
export const GUIDE_SHOWN = "guide_shown_at";

/** The look the driver chose in the menu of the home screen: `system`, `light` or `dark`. */
export const THEME = "theme";

/**
 * The version of the notice of what leaves the phone that the driver read
 * (`ui/screens/NetworkNotice.tsx`): shown on the first start, before the map loads a tile, and
 * again whenever its text says something new (issue #10).
 */
export const NETWORK_NOTICE = "network_notice_read";

/** The version of the notice's text: raised when what leaves the phone changes. */
export const NETWORK_NOTICE_VERSION = "1";

/** Whether the notice is to be shown: never read, or read in an older version. */
export function networkNoticeDue(read: string | null): boolean {
  return read !== NETWORK_NOTICE_VERSION;
}

export const SETTING_KEYS = [
  DISCLOSURE_ACCEPTED,
  NOTIFICATIONS_ASKED,
  THEME,
  NETWORK_NOTICE,
  GUIDE_SHOWN,
] as const;
export type SettingKey = (typeof SETTING_KEYS)[number];

export type ThemeChoice = "system" | "light" | "dark";

/** The look from its stored value: the one of the system unless light or dark was chosen. */
export function themeChoiceOf(value: string | null): ThemeChoice {
  return value === "light" || value === "dark" ? value : "system";
}

export interface Settings {
  /** The value, `null` when it was never set. */
  get(key: SettingKey): Promise<string | null>;
  set(key: SettingKey, value: string): Promise<void>;
}

export function createSettings(db: SqlDb): Settings {
  return {
    async get(key) {
      const row = await db.one<{ value: string }>("SELECT value FROM meta WHERE key = ?", [key]);
      return row?.value ?? null;
    },
    async set(key, value) {
      await db.run(
        "INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
        [key, value],
      );
    },
  };
}
