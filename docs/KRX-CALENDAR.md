# KRX calendar

`src/calendar/krx-closures.json` is the checked-in official closure snapshot
used by `krx-sdk`. Covered weekdays not listed are verified sessions. Weekends
and listed closures are skipped without spending quota. Uncovered historical
weekdays remain observable probes; future fallback is conservative and emits a
diagnostic rather than silently claiming official coverage.

The Rust SDK owns runtime date selection and range partitioning. The maintainer
script owns only snapshot freshness:

```bash
pnpm calendar:check
pnpm calendar:update
```

Review every added, removed, or renamed closure before committing an update.

## Weekly contract check

The Thursday 06:20 KST workflow compares the official calendar before spending
API quota. Only HTTP 403 on the initial public page permits a recent maintainer
check. The runner logs a warning and verifies the version, KST year, snapshot
hash and time against the current clock. Future checks and checks older than
24 hours fail. OTP errors, data errors and calendar differences still stop
the workflow. Manual dry runs make no network requests to KRX.

On a machine with access to the public calendar, refresh the repository variable
from a clean checkout of current `origin/main` before the weekly run. Allow
time for GitHub scheduling delays. No KRX API key is needed.

```sh
record=$(node scripts/release-calendar.mjs evidence) &&
  gh variable set KRX_CALENDAR_CHECK --repo cpaikr/krx-cli --body "$record"
```

If the variable is unset, the same 24-hour check applies to the release record.
A release record alone cannot cover recurring runs. If the live comparison fails,
investigate the difference and rerun it after any reviewed update. Never edit
the timestamp manually.

## Release verification

The public calendar page can return HTTP 403 to hosted runners. The release
hook runs `node scripts/release-calendar.mjs record` on the maintainer machine
and stages `release-calendar-check.json` only after the official dates and
names match. No API key is needed. The record documents the maintainer's
comparison. KRX does not sign it.

Tag CI verifies the package version, KST year and SHA-256 of the parsed snapshot
against this record. The check must occur within 24 hours before the release
commit and in the same KST year. Using the commit time keeps reruns repeatable.
The scheduled live check remains independent.
