import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { pathToFileURL } from "node:url";

import { CalendarPageForbidden, fetchOfficialYear } from "./krx-calendar.mjs";

function yearAt(date) {
  return new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Seoul",
    year: "numeric",
  }).format(date);
}

function evidence(calendar, version, year) {
  // Hash parsed JSON so a Windows checkout and a Linux runner agree.
  const sha256 = createHash("sha256")
    .update(JSON.stringify(calendar))
    .digest("hex");
  return { version, year, sha256 };
}

export async function recordCalendar(
  calendar,
  version,
  now,
  fetchYear = fetchOfficialYear,
) {
  const year = yearAt(now);
  assert.deepEqual(
    calendar.years[year],
    await fetchYear(year),
    "Official calendar differs. Run pnpm calendar:check and review changes before releasing.",
  );
  return {
    ...evidence(calendar, version, year),
    checkedAt: new Date(Math.floor(now.getTime() / 1000) * 1000).toISOString(),
  };
}

export function verifyCalendar(calendar, version, record, referenceTime) {
  const { checkedAt, ...actual } = record;
  const checked = new Date(checkedAt);
  assert.equal(checkedAt, checked.toISOString(), "Invalid calendar check time");
  const age = referenceTime - checked;
  assert.ok(
    age >= 0 && age <= 86400000,
    "Calendar check must precede verification by at most one day",
  );
  const year = yearAt(referenceTime);
  assert.equal(yearAt(checked), year);
  assert.deepEqual(
    actual,
    evidence(calendar, version, year),
    "Calendar evidence mismatch",
  );
}

export async function checkScheduled(
  calendar,
  version,
  now,
  loadRecord,
  fetchYear = fetchOfficialYear,
) {
  try {
    await recordCalendar(calendar, version, now, fetchYear);
    return "live";
  } catch (error) {
    if (!(error instanceof CalendarPageForbidden)) throw error;
    try {
      const record = await loadRecord();
      verifyCalendar(calendar, version, record, now);
      return record.checkedAt;
    } catch (cause) {
      throw new Error(
        "KRX calendar page returned HTTP 403 and no valid check is available. Refresh KRX_CALENDAR_CHECK as described in docs/KRX-CALENDAR.md.",
        { cause },
      );
    }
  }
}

if (
  process.argv[1] &&
  pathToFileURL(process.argv[1]).href === import.meta.url
) {
  const [mode, tag] = process.argv.slice(2);
  const read = async (path) =>
    JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
  const calendar = await read("../src/calendar/krx-closures.json");
  const { version } = await read("../package.json");
  const path = "../release-calendar-check.json";
  if (mode === "scheduled") {
    const result = await checkScheduled(calendar, version, new Date(), () =>
      process.env.KRX_CALENDAR_CHECK
        ? JSON.parse(process.env.KRX_CALENDAR_CHECK)
        : read(path),
    );
    if (result !== "live")
      process.stdout.write(
        `::warning::KRX calendar page returned HTTP 403. Using matching maintainer check from ${result}\n`,
      );
  } else if (mode === "evidence") {
    const record = await recordCalendar(calendar, version, new Date());
    process.stdout.write(JSON.stringify(record) + "\n");
    process.exit(0);
  } else if (mode === "record") {
    const record = await recordCalendar(calendar, version, new Date());
    await writeFile(
      new URL(path, import.meta.url),
      JSON.stringify(record, null, 2) + "\n",
    );
  } else if (mode === "check" && tag) {
    assert.equal(tag, "v" + version);
    const date = execFileSync("git", ["show", "-s", "--format=%cI", "HEAD"], {
      encoding: "utf8",
    });
    verifyCalendar(calendar, version, await read(path), new Date(date.trim()));
  } else if (mode === "check" && tag === "") {
    const year = yearAt(new Date());
    assert.ok(
      Object.keys(calendar.years[year] ?? {}).length,
      "Missing KRX calendar for " + year,
    );
  } else {
    throw new Error(
      "Expected scheduled, evidence, record or check <release-tag-or-empty>",
    );
  }
  process.stdout.write(`Release calendar ${version}: ${mode} passed\n`);
}
