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
The scheduled contract workflow checks calendar freshness before credentialed
calls.

## Release verification

The public calendar page can return HTTP 403 to hosted runners. The release
hook runs `node scripts/release-calendar.mjs record` on the maintainer machine
and stages `src/calendar/release-check.json` only after the official dates and
names match. No API key is needed. The record documents the maintainer's
comparison. KRX does not sign it.

Tag CI verifies the package version, KST year and SHA-256 of the parsed snapshot
against this record. The check must occur within 24 hours before the release
commit and in the same KST year. Using the commit time keeps reruns repeatable.
The scheduled live check remains independent.
