import { deleteKeys } from "./kvStore.js";

/**
 * Stored data nothing reads any more, removed so it doesn't linger.
 * - athlete-dashboard:file: the uploaded athlete dashboard page (with health
 *   data in it), replaced by the native Athlete page.
 * Deleting a key that's already gone is harmless, so this can run often.
 */
const RETIRED_KEYS = ["athlete-dashboard:file"];

export async function clearRetiredKeys(): Promise<number> {
  try {
    return await deleteKeys(RETIRED_KEYS);
  } catch (error) {
    console.error("Failed to clear retired keys", error);
    return 0;
  }
}
