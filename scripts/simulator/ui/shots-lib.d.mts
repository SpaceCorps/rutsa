export const SHOT_STEPS: string[];
export const PREFERRED_DEVICE: string;
export const MARKERS: { place: string; route: string };
export function pickDevice(
  list: { devices: Record<string, { udid: string; name: string; isAvailable?: boolean }[]> },
  preferred?: string,
): { udid: string; name: string; runtime: string } | null;
export function statusBarArgs(device: string): string[];
export function testArgs(options: {
  project: string;
  scheme?: string;
  device: string;
  derivedData: string;
  resultBundle: string;
  only: string[];
}): string[];
export function runnerEnv(
  env: Record<string, string | undefined>,
): Record<string, string | undefined>;
export function hostAction(line: string): "place" | "route" | null;
export function sessionVerdict(line: string): "passed" | "failed" | null;
