import { describe, test, expect } from "vitest";
import { getEffectiveStatus } from "@/lib/effective-status";

const FUTURE = "2099-01-01T00:00:00Z";
const PAST = "2020-01-01T00:00:00Z";

describe("getEffectiveStatus", () => {
  test("scheduled with past kickoff becomes in_progress", () => {
    expect(getEffectiveStatus({ status: "scheduled", kickoffAt: PAST })).toBe(
      "in_progress",
    );
  });

  test("scheduled with future kickoff stays scheduled", () => {
    expect(getEffectiveStatus({ status: "scheduled", kickoffAt: FUTURE })).toBe(
      "scheduled",
    );
  });

  test("non-scheduled statuses stay unchanged even when kickoff passed", () => {
    expect(getEffectiveStatus({ status: "in_progress", kickoffAt: PAST })).toBe(
      "in_progress",
    );
    expect(getEffectiveStatus({ status: "finished", kickoffAt: PAST })).toBe(
      "finished",
    );
  });

  test("missing kickoffAt stays scheduled", () => {
    expect(getEffectiveStatus({ status: "scheduled" })).toBe("scheduled");
  });
});
