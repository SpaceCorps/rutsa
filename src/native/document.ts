import { Directory, File, Paths } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

/**
 * The PDF of a trip on the phone (Export on its screen): printed from the page of
 * `ui/view/trip-document.ts` by the phone's own print system (expo-print, no server), moved to a
 * folder of its own in the cache under the name the one it is sent to sees, and handed to the
 * system's share sheet (expo-sharing), which the driver chooses from: a chat, mail, print, Files.
 * Rutsa sends nothing itself.
 *
 * The trips are encrypted on the phone and a PDF is not: it is deleted when the screen of the
 * export closes, and every PDF left (the app was closed on that screen) when the app starts and
 * when the trips are erased.
 */

/** The folder of the PDFs, in the cache: the system may empty it, and nothing in it is kept. */
const folder = () => new Directory(Paths.cache, "documents");

/**
 * Prints the page into a PDF of one A4 page and gives it its name. A PDF of the same name made
 * before is replaced. Returns its address, for the share sheet.
 */
export async function makePdf(
  html: string,
  fileName: string,
  page: { width: number; height: number },
): Promise<string> {
  const printed = await Print.printToFileAsync({ html, width: page.width, height: page.height });
  const into = folder();
  into.create({ intermediates: true, idempotent: true });
  const named = new File(into, fileName);
  const made = new File(printed.uri);
  await made.move(named, { overwrite: true });
  return named.uri;
}

/** Opens the system's share sheet with the PDF; resolves when it closes. */
export async function sharePdf(uri: string, title: string): Promise<void> {
  await Sharing.shareAsync(uri, {
    mimeType: "application/pdf",
    UTI: "com.adobe.pdf",
    dialogTitle: title,
  });
}

/** Deletes one PDF; one already gone is no failure. */
export function dropPdf(uri: string): void {
  try {
    const file = new File(uri);
    if (file.exists) file.delete();
  } catch {
    // It goes with the cache, or at the next start.
  }
}

/** Deletes every PDF made so far: at the start of the app and when the trips are erased. */
export function dropAllPdfs(): void {
  try {
    const into = folder();
    if (into.exists) into.delete();
  } catch {
    // Tried again at the next start.
  }
}
