/**
 * Two half-open intervals [aStart, aEnd) and [bStart, bEnd) overlap iff
 * aStart < bEnd AND bStart < aEnd.
 *
 * Half-open means the end instant is NOT part of the interval, so a booking
 * ending at 11:00 and one starting at 11:00 are back-to-back, not overlapping.
 */
export function intervalsOverlap(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export function assertValidInterval(startTime: Date, endTime: Date): void {
  if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
    throw new Error("startTime/endTime must be valid ISO-8601 date strings.");
  }
  if (startTime.getTime() >= endTime.getTime()) {
    throw new Error("startTime must be strictly before endTime.");
  }
}
