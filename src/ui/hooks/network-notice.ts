import { useEffect, useState } from "react";
import { NETWORK_NOTICE, NETWORK_NOTICE_VERSION, networkNoticeDue } from "../../core/settings.ts";
import { getSettings } from "../../native/store.ts";

/**
 * Whether the notice of what leaves the phone is still to be read (issue #10): `null` while the
 * settings are read, then `due`, and `read()` once the driver went on. A setting that cannot be
 * read shows the notice: better once too often than a map that loads before it. One that cannot
 * be kept lets the driver on all the same, and the notice comes again at the next start.
 */
export function useNetworkNotice(): { due: boolean | null; read: () => void } {
  const [due, setDue] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    getSettings()
      .then((settings) => settings.get(NETWORK_NOTICE))
      .then(
        (value) => alive && setDue(networkNoticeDue(value)),
        () => alive && setDue(true),
      );
    return () => {
      alive = false;
    };
  }, []);
  const read = () => {
    setDue(false);
    getSettings()
      .then((settings) => settings.set(NETWORK_NOTICE, NETWORK_NOTICE_VERSION))
      .catch(() => undefined);
  };
  return { due, read };
}
