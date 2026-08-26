/**
 * Opaque cursor = base64("<startTimeISO>|<id>").
 * Encoding both the sort key (startTime) and a tiebreaker (id) lets us page
 * through bookings that share the exact same startTime without skipping or
 * repeating rows.
 */
export interface DecodedCursor {
  startTime: Date;
  id: string;
}

export function encodeCursor(startTime: Date, id: string): string {
  const raw = `${startTime.toISOString()}|${id}`;
  return Buffer.from(raw, "utf-8").toString("base64");
}

export function decodeCursor(cursor: string): DecodedCursor {
  const raw = Buffer.from(cursor, "base64").toString("utf-8");
  const [startTimeIso, id] = raw.split("|");
  if (!startTimeIso || !id) {
    throw new Error("Invalid cursor.");
  }
  const startTime = new Date(startTimeIso);
  if (Number.isNaN(startTime.getTime())) {
    throw new Error("Invalid cursor.");
  }
  return { startTime, id };
}
