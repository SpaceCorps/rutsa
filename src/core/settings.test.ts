import { beforeEach, describe, expect, test } from "vite-plus/test";
import { memoryDb } from "../test-support/memory-db.ts";
import { migrate } from "./schema.ts";
import {
  DISCLOSURE_ACCEPTED,
  NETWORK_NOTICE,
  NETWORK_NOTICE_VERSION,
  THEME,
  createSettings,
  networkNoticeDue,
  themeChoiceOf,
  type Settings,
} from "./settings.ts";
import type { SqlDb } from "./sql.ts";

let db: SqlDb;
let settings: Settings;

beforeEach(async () => {
  db = memoryDb();
  await migrate(db);
  settings = createSettings(db);
});

describe("the settings of the app", () => {
  test("a setting that was never set is null", async () => {
    expect(await settings.get(DISCLOSURE_ACCEPTED)).toBeNull();
  });

  test("a value is kept, and a second set replaces it", async () => {
    await settings.set(DISCLOSURE_ACCEPTED, "2026-11-22T10:00:00.000Z");
    expect(await settings.get(DISCLOSURE_ACCEPTED)).toBe("2026-11-22T10:00:00.000Z");
    await settings.set(DISCLOSURE_ACCEPTED, "2026-11-23T08:00:00.000Z");
    expect(await settings.get(DISCLOSURE_ACCEPTED)).toBe("2026-11-23T08:00:00.000Z");
    expect(await db.all("SELECT key FROM meta")).toEqual([{ key: DISCLOSURE_ACCEPTED }]);
  });

  test("a value is in the file: another connection to it reads it (the next start)", async () => {
    await settings.set(DISCLOSURE_ACCEPTED, "x");
    expect(await createSettings(db).get(DISCLOSURE_ACCEPTED)).toBe("x");
  });
});

describe("the notice of what leaves the phone (issue #10)", () => {
  test("is due on a first start, read once it is accepted, and stays read", async () => {
    expect(networkNoticeDue(await settings.get(NETWORK_NOTICE))).toBe(true);
    await settings.set(NETWORK_NOTICE, NETWORK_NOTICE_VERSION);
    expect(networkNoticeDue(await createSettings(db).get(NETWORK_NOTICE))).toBe(false);
  });

  test("is due again when its text is newer than the one read", () => {
    expect(networkNoticeDue("0")).toBe(true);
    expect(networkNoticeDue(NETWORK_NOTICE_VERSION)).toBe(false);
  });

  test("is due though the explanation of the location was accepted before it existed", async () => {
    await settings.set(DISCLOSURE_ACCEPTED, "2026-12-06T10:00:00.000Z");
    expect(networkNoticeDue(await settings.get(NETWORK_NOTICE))).toBe(true);
  });
});

describe("the look of the app", () => {
  test("follows the system until light or dark is chosen, and stays chosen", async () => {
    expect(themeChoiceOf(await settings.get(THEME))).toBe("system");
    await settings.set(THEME, "dark");
    expect(themeChoiceOf(await createSettings(db).get(THEME))).toBe("dark");
    await settings.set(THEME, "light");
    expect(themeChoiceOf(await settings.get(THEME))).toBe("light");
  });

  test("a value it does not know is the system's", () => {
    expect(themeChoiceOf("sepia")).toBe("system");
    expect(themeChoiceOf(null)).toBe("system");
  });
});
