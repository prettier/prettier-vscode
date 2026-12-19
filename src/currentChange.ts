import { patchCoordinates } from "@mattbusel/throng-review/coordinates";

// Return the contiguous block of new-side edits containing the zero-based cursor.
export function currentChange(patch: string, cursor: number) {
  let first = -1;
  let last = -1;
  for (const row of patchCoordinates(patch)) {
    if (row.type !== "added") continue;
    const line = row.newLine - 1;
    if (line !== last + 1 || first === -1) {
      if (last >= cursor) break;
      first = line;
    }
    last = line;
  }
  return first >= 0 && first <= cursor && cursor <= last
    ? { first, last }
    : undefined;
}
