import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import process from "node:process";
import { pathToFileURL } from "node:url";

import { fetchOfficialYear } from "./krx-calendar.mjs";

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

export function verifyCalendar(calendar, version, record, committedAt) {
  const { checkedAt, ...actual } = record;
  const checked = new Date(checkedAt);
  // Anchor freshness to the release commit so later retries stay reproducible.
  const age = committedAt - checked;
  assert.ok(
    age >= 0 && age <= 86400000,
    "Calendar check must precede the release commit by at most one day",
  );
  const year = yearAt(committedAt);
  assert.equal(yearAt(checked), year);
  assert.deepEqual(
    actual,
    evidence(calendar, version, year),
    "Release calendar evidence mismatch",
  );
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
  const path = "../src/calendar/release-check.json";
  if (mode === "record") {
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
    throw new Error("Expected record or check <release-tag-or-empty>");
  }
  process.stdout.write(`Release calendar ${version}: ${mode} passed\n`);
}
