# Testing

The deterministic repository gate is:

```bash
pnpm install --frozen-lockfile --ignore-scripts
pnpm verify
```

It runs the atomic-cutover absence/mutation gate, OpenAPI and product contracts,
the deterministic exchange-calendar-aware contract-drift dry run, lint and
public Node type checks, maintainer tests, Node facade tests, the full Rust
workspace check/Clippy/test suite, Rust advisory/license/source enforcement,
calendar freshness, and the production dependency audit.

Native archive certification builds `krx-cli` and `krx-node` once, assembles a
manifest target, packs it, and installs that exact archive with scripts
disabled. `scripts/native-package/certify.mjs` checks package layout, target
identity, executable behavior, public JavaScript/TypeScript consumers,
cancellation, binding privacy, and the packaged skill. The compatibility gate
then runs the frozen compatibility scenarios and exact cache-migration
postconditions against the same archive.

Blacksmith CI certifies Linux GNU x64 and ARM64 under Node 22, 24, and 26.
Node 26 also regenerates the contracts and checks for changes. Node 24 runs
the frozen CLI compatibility scenarios on both architectures.
The release workflow builds macOS ARM64, Linux GNU x64/ARM64, and Windows x64,
with packaging only on macOS. The Windows build runs
`node scripts/native-package/smoke.mjs target/native-package/win32-x64-msvc/artifacts`
under Node 26 before upload. It installs the sole archive offline in a temporary
project, checks the installed CLI's stock schema against the frozen response
fields, and checks the public Node client's operation count. Rust verification,
consumer certification, and installed-product compatibility run only on Linux.
Linux reports bind source revision and archive SHA-256 before publication;
all four archives remain required. Manual dispatch defaults to this scope without
publishing. Select `windows_only` to run only the Windows package check without
contacting KRX. Version-tag pushes publish only after the full gate passes.
[Releasing](RELEASING.md) owns publication and recovery procedures.

`tests/scripts/release.test.ts` exercises the actual release-it version-bump
lifecycle in temporary Git/Cargo workspaces, rejects incomplete or mismatched
artifact evidence, and tests publication and recovery through a local GitHub CLI
fixture. These tests do not create real tags or releases on GitHub.

Credentialed contract drift is separate because it spends quota and requires a
repository secret. Use `pnpm contract:dry-run` before any live run.
