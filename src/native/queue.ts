import { createSerial } from "../core/serial.ts";

/**
 * The one queue of the recording in this process (`core/serial.ts`): the actions of the buttons
 * and the check of a recording (`actions.ts`), and the stop of the updates that the location task
 * asks for when no trip is open (`task.ts`, issue #7), run one after another, so that stop cannot
 * land after a Start.
 */
export const serial = createSerial();
