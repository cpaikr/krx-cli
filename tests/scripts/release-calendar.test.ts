import { expect, it, vi } from "vitest";
import {
  recordCalendar,
  verifyCalendar,
} from "../../scripts/release-calendar.mjs";

const check = new Date("2025-12-31T15:00:00.900Z");
const commit = new Date("2025-12-31T15:00:00Z");
const year = { "20260101": "New Year's Day" };
const calendar = { years: { "2026": year } };
const version = "1.9.2";

it("binds the live KST year check to the version and calendar at Git second precision", async () => {
  const fetchYear = vi.fn().mockResolvedValue(year);
  const record = await recordCalendar(calendar, version, check, fetchYear);
  expect(fetchYear).toHaveBeenCalledWith("2026");
  verifyCalendar(calendar, version, record, commit);
  expect(() => verifyCalendar(calendar, "1.9.3", record, commit)).toThrow(
    /mismatch/,
  );
  expect(() => verifyCalendar({ years: {} }, version, record, commit)).toThrow(
    /mismatch/,
  );
  for (const delta of [-1000, 86401000]) {
    expect(() =>
      verifyCalendar(calendar, version, record, new Date(+commit + delta)),
    ).toThrow(/precede/);
  }
});

it("rejects a previous KST year's check even within a day", async () => {
  const record = await recordCalendar(
    calendar,
    version,
    check,
    async () => year,
  );
  expect(() =>
    verifyCalendar(
      calendar,
      version,
      { ...record, checkedAt: "2025-12-31T14:59:59Z" },
      commit,
    ),
  ).toThrow();
});

it("never records a failed lookup or mismatched snapshot", async () => {
  await expect(
    recordCalendar(calendar, version, check, async () => {
      throw new Error("HTTP 403");
    }),
  ).rejects.toThrow("HTTP 403");
  await expect(
    recordCalendar(calendar, version, check, async () => ({})),
  ).rejects.toThrow(/differs/);
});
