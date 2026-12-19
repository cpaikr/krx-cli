import { expect, it, vi } from "vitest";
import { fetchOfficialYear } from "../../scripts/krx-calendar.mjs";
import {
  checkScheduled,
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

it("accepts a matching recent check only when the public page returns 403", async () => {
  const record = await recordCalendar(
    calendar,
    version,
    check,
    async () => year,
  );
  const load = vi.fn().mockResolvedValue(record);
  const fail = (status: number) => () =>
    fetchOfficialYear("2026", async () => new Response(null, { status }));
  await expect(
    checkScheduled(calendar, version, check, load, async () => year),
  ).resolves.toBe("live");
  await expect(
    checkScheduled(calendar, version, check, load, async () => ({})),
  ).rejects.toThrow(/differs/);
  await expect(
    checkScheduled(calendar, version, check, load, fail(500)),
  ).rejects.toThrow(/500/);
  expect(load).not.toHaveBeenCalled();
  await expect(
    checkScheduled(calendar, version, check, load, fail(403)),
  ).resolves.toBe(record.checkedAt);
  await expect(
    checkScheduled(
      calendar,
      version,
      new Date(+check + 86400000),
      load,
      fail(403),
    ),
  ).rejects.toThrow(/403.*KRX_CALENDAR_CHECK/);
  await expect(
    checkScheduled({ years: {} }, version, check, load, fail(403)),
  ).rejects.toThrow(/403.*KRX_CALENDAR_CHECK/);
});
