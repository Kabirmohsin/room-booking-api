import { describe, it, expect } from "bun:test";
import { intervalsOverlap, assertValidInterval } from "../src/utils/overlap.js";

describe("intervalsOverlap", () => {
  it("detects a clear overlap", () => {
    const a = [new Date("2026-01-01T10:00:00Z"), new Date("2026-01-01T11:00:00Z")];
    const b = [new Date("2026-01-01T10:30:00Z"), new Date("2026-01-01T11:30:00Z")];
    expect(intervalsOverlap(a[0]!, a[1]!, b[0]!, b[1]!)).toBe(true);
  });

  it("treats back-to-back bookings as non-overlapping (half-open interval)", () => {
    const a = [new Date("2026-01-01T10:00:00Z"), new Date("2026-01-01T11:00:00Z")];
    const b = [new Date("2026-01-01T11:00:00Z"), new Date("2026-01-01T12:00:00Z")];
    expect(intervalsOverlap(a[0]!, a[1]!, b[0]!, b[1]!)).toBe(false);
  });

  it("detects containment as an overlap", () => {
    const a = [new Date("2026-01-01T09:00:00Z"), new Date("2026-01-01T12:00:00Z")];
    const b = [new Date("2026-01-01T10:00:00Z"), new Date("2026-01-01T11:00:00Z")];
    expect(intervalsOverlap(a[0]!, a[1]!, b[0]!, b[1]!)).toBe(true);
  });

  it("returns false for completely separate intervals", () => {
    const a = [new Date("2026-01-01T09:00:00Z"), new Date("2026-01-01T10:00:00Z")];
    const b = [new Date("2026-01-01T11:00:00Z"), new Date("2026-01-01T12:00:00Z")];
    expect(intervalsOverlap(a[0]!, a[1]!, b[0]!, b[1]!)).toBe(false);
  });
});

describe("assertValidInterval", () => {
  it("throws when startTime is after endTime", () => {
    expect(() =>
      assertValidInterval(
        new Date("2026-01-01T11:00:00Z"),
        new Date("2026-01-01T10:00:00Z")
      )
    ).toThrow();
  });

  it("throws when startTime equals endTime", () => {
    const t = new Date("2026-01-01T10:00:00Z");
    expect(() => assertValidInterval(t, t)).toThrow();
  });

  it("does not throw for a valid interval", () => {
    expect(() =>
      assertValidInterval(
        new Date("2026-01-01T10:00:00Z"),
        new Date("2026-01-01T11:00:00Z")
      )
    ).not.toThrow();
  });
});
