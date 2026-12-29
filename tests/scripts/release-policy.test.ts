import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import YAML from "yaml";

function readRepositoryFile(path: string): string {
  return readFileSync(
    new URL(`../../${path}`, import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
}

const approvedBlacksmithRunners = new Set([
  "blacksmith-2vcpu-ubuntu-2404",
  "blacksmith-2vcpu-ubuntu-2404-arm",
]);

function assertBlacksmithWorkflow(source: string): void {
  const workflow = YAML.parse(source) as {
    jobs?: Record<string, Record<string, unknown>>;
  };
  expect(workflow.jobs).toBeDefined();

  for (const [jobName, job] of Object.entries(workflow.jobs ?? {})) {
    if (job.uses !== undefined) {
      expect(
        job.uses,
        `${jobName} must call a local reusable workflow`,
      ).toMatch(/^\.\/\.github\/workflows\//u);
      continue;
    }

    const runsOn = job["runs-on"];
    expect(runsOn, `${jobName} must declare runs-on`).toBeTypeOf("string");
    if (runsOn === "${{ matrix.runner }}") {
      const strategy = job.strategy as {
        matrix?: {
          runner?: unknown;
          include?: Array<{ runner?: unknown }>;
        };
      };
      const matrix = strategy.matrix;
      const runnerAxis = Array.isArray(matrix?.runner) ? matrix.runner : [];
      const includeRunners = (matrix?.include ?? []).map(
        (candidate) => candidate.runner,
      );
      const candidates = [...runnerAxis, ...includeRunners];
      expect(
        candidates.length,
        `${jobName} must declare a nonempty matrix runner domain`,
      ).toBeGreaterThan(0);
      for (const candidate of candidates) {
        expect(
          typeof candidate === "string" &&
            approvedBlacksmithRunners.has(candidate),
          `${jobName} has an unapproved matrix runner ${String(candidate)}`,
        ).toBe(true);
      }
      continue;
    }
    if (runsOn === "${{ matrix.target.runner }}") {
      const strategy = job.strategy as {
        matrix?: { target?: Array<{ runner?: string }> };
      };
      for (const candidate of strategy.matrix?.target ?? []) {
        expect(
          approvedBlacksmithRunners.has(candidate.runner ?? ""),
          `${jobName} has an unapproved target runner ${candidate.runner}`,
        ).toBe(true);
      }
      continue;
    }

    expect(
      approvedBlacksmithRunners.has(String(runsOn)),
      `${jobName} has an unapproved runner ${String(runsOn)}`,
    ).toBe(true);
  }
}

describe("private Git release policy", () => {
  it("keeps routine verification on Blacksmith Linux runners", () => {
    const workflows = [
      ".github/workflows/ci.yml",
      ".github/workflows/contract-drift.yml",
      ".github/workflows/rust-vertical-slice.yml",
    ].map(readRepositoryFile);

    for (const workflow of workflows) assertBlacksmithWorkflow(workflow);

    expect(workflows[0]).toContain(
      "macOS and Windows are intentionally omitted to reduce CI compute cost",
    );
    expect(workflows[2]).toContain(
      "continuous CI intentionally omits them to reduce compute cost",
    );
  });

  it("rejects non-Blacksmith literal, matrix, and added-job runners", () => {
    const ci = readRepositoryFile(".github/workflows/ci.yml");
    expect(() =>
      assertBlacksmithWorkflow(
        ci.replace(
          "runs-on: blacksmith-2vcpu-ubuntu-2404",
          "runs-on: self-hosted",
        ),
      ),
    ).toThrow(/unapproved runner self-hosted/u);

    const native = readRepositoryFile(
      ".github/workflows/rust-vertical-slice.yml",
    );
    expect(() =>
      assertBlacksmithWorkflow(
        native.replace(
          "runner: blacksmith-2vcpu-ubuntu-2404-arm",
          "runner: ubuntu-24.04-arm",
        ),
      ),
    ).toThrow(/unapproved matrix runner ubuntu-24\.04-arm/u);

    expect(() =>
      assertBlacksmithWorkflow(
        `${ci}\n  unauthorized:\n    runs-on: self-hosted\n    steps: []\n`,
      ),
    ).toThrow(/unauthorized has an unapproved runner self-hosted/u);

    expect(() =>
      assertBlacksmithWorkflow(
        `${ci}\n  unauthorized-matrix:\n    runs-on: \${{ matrix.runner }}\n    strategy:\n      matrix:\n        runner: [self-hosted]\n    steps: []\n`,
      ),
    ).toThrow(
      /unauthorized-matrix has an unapproved matrix runner self-hosted/u,
    );
  });

  it("keeps the root maintainer-only and gates tags on verified upstream main", () => {
    const packageJson = JSON.parse(readRepositoryFile("package.json"));
    const release = packageJson["release-it"];

    expect(packageJson.private).toBe(true);
    expect(packageJson.bin).toBeUndefined();
    expect(packageJson.dependencies).toBeUndefined();
    for (const hook of ["preinstall", "install", "postinstall", "prepare"]) {
      expect(packageJson.scripts[hook]).toBeUndefined();
    }
    expect(packageJson.repository.url).toBe(
      "git+https://github.com/cpaikr/krx-cli.git",
    );
    expect(release.git).toMatchObject({
      requireBranch: "main",
      requireCleanWorkingDir: true,
      requireUpstream: true,
    });
    expect(release.hooks["after:init"]).toBe(
      "node scripts/release-version.mjs upstream",
    );
    expect(release.hooks["after:bump"]).toEqual([
      "node scripts/release-version.mjs sync",
      "node scripts/release-version.mjs check",
      "node scripts/release-calendar.mjs record",
      "git add release-calendar-check.json",
      "pnpm cutover:check",
    ]);
    expect(release.github.release).toBe(false);
    expect(release.npm.publish).toBe(false);
  });

  it("certifies tagged private native archives without source installation", () => {
    const workflow = readRepositoryFile(".github/workflows/release.yml");
    const nativePackage = JSON.parse(
      readRepositoryFile("packages/node/package.json"),
    );

    expect(workflow).toContain("name: Native release");
    expect(workflow).toContain("tags:\n      - v*");
    expect(workflow).toContain("scripts/native-package/assemble.mjs");
    expect(workflow).toContain("scripts/native-package/pack.mjs");
    expect(workflow).toContain("scripts/native-package/certify.mjs");
    const release = YAML.parse(workflow);
    const targets = JSON.parse(
      readRepositoryFile("contracts/product/v1/native-targets.json"),
    );
    expect(
      release.jobs.build.strategy.matrix.include.map(
        (target: { id: string }) => target.id,
      ),
    ).toEqual(targets.targets.map((target: { id: string }) => target.id));
    expect(
      release.jobs.consume.strategy.matrix.target.map(
        (target: { id: string }) => target.id,
      ),
    ).toEqual(targets.distribution.continuousCertificationTargets);
    expect(release.jobs.consume.strategy.matrix.node).toEqual(
      targets.distribution.nodeMajors,
    );
    expect(release.jobs.build.needs).toBe("verify");
    expect(release.jobs.consume.needs).toEqual(["build", "verify-native"]);
    const {
      build,
      "windows-candidate": candidate,
      ...verificationJobs
    } = release.jobs;
    expect(release.on.workflow_dispatch.inputs.windows_only).toMatchObject({
      type: "boolean",
      default: false,
    });
    expect(release.jobs.verify.if).toBe(
      "github.event_name != 'workflow_dispatch' || !inputs.windows_only",
    );
    expect(candidate.if).toBe(
      "github.event_name == 'workflow_dispatch' && inputs.windows_only",
    );
    expect(candidate.needs).toBeUndefined();
    expect(candidate.permissions).toBeUndefined();
    expect(candidate["continue-on-error"]).toBeUndefined();
    expect(candidate["runs-on"]).toBe("${{ matrix.runner }}");
    expect(candidate.strategy.matrix).toEqual({
      include: [
        build.strategy.matrix.include.find(
          (target: { id: string }) => target.id === "win32-x64-msvc",
        ),
      ],
    });
    expect(candidate.steps).toEqual(build.steps);
    expect(release.jobs["verify-native"].needs).toBe("verify");
    assertBlacksmithWorkflow(YAML.stringify({ jobs: verificationJobs }));
    expect(Object.keys(release.on).sort()).toEqual([
      "push",
      "workflow_dispatch",
    ]);
    expect(release.on.push).toEqual({ tags: ["v*"] });
    expect(build.strategy.matrix.include).toContainEqual(
      expect.objectContaining({
        id: "win32-x64-msvc",
        runner: "blacksmith-2vcpu-windows-2025",
        "node-arch": "x64",
      }),
    );
    const conditional = build.steps.filter((step: { if?: string }) => step.if);
    expect(conditional).toMatchObject([
      {
        if: "matrix.id == 'win32-x64-msvc'",
        run: "node scripts/native-package/smoke.mjs target/native-package/${{ matrix.id }}/artifacts",
      },
    ]);
    const smoke = build.steps.indexOf(conditional[0]);
    expect(build.steps[smoke - 1].run).toContain(
      "scripts/native-package/pack.mjs",
    );
    expect(build.steps[smoke + 1].with.path).toBe(
      "target/native-package/${{ matrix.id }}/artifacts/*.tgz",
    );
    expect(conditional[0]).not.toHaveProperty("continue-on-error");
    expect(build).not.toHaveProperty("continue-on-error");
    for (const step of build.steps) {
      expect(step.run ?? "").not.toMatch(/cargo (?:test|check|clippy|fmt)\b/u);
    }
    expect(
      release.jobs["verify-native"].steps
        .map((step: { run?: string }) => step.run)
        .join("\n"),
    ).toContain("cargo test --locked --workspace --all-features");
    const source = release.jobs.verify.steps.find(
      (step: { env?: { RELEASE_TAG?: string } }) => step.env?.RELEASE_TAG,
    );
    expect(source.env.RELEASE_TAG).toBe(
      "${{ github.ref_type == 'tag' && github.ref_name || '' }}",
    );
    expect(source.run.trim().split("\n")).toEqual([
      'node scripts/release-version.mjs check "$RELEASE_TAG"',
      'node scripts/release-calendar.mjs check "$RELEASE_TAG"',
    ]);
    expect(source).not.toHaveProperty("if");
    expect(source).not.toHaveProperty("continue-on-error");
    const gate = release.jobs.verify.steps.filter(
      (step: { run?: string }) => step.run === "pnpm check && pnpm audit:prod",
    );
    expect(gate).toHaveLength(1);
    expect(gate[0]).not.toHaveProperty("if");
    expect(gate[0]).not.toHaveProperty("continue-on-error");
    expect(release.jobs.verify).not.toHaveProperty("continue-on-error");
    expect(release.jobs.certification.needs).toEqual(["build", "consume"]);
    expect(release.jobs.publish.needs).toBe("certification");
    expect(release.jobs.publish.if).toBe(
      "github.event_name == 'push' && startsWith(github.ref, 'refs/tags/v')",
    );
    expect(release.on).toHaveProperty("workflow_dispatch");
    expect(release.permissions).toEqual({ contents: "read" });
    expect(release.jobs.publish.permissions).toEqual({ contents: "write" });
    for (const name of ["verify", "build", "consume", "certification"]) {
      expect(release.jobs[name].permissions).toBeUndefined();
      if (name !== "verify") expect(release.jobs[name].if).toBeUndefined();
    }
    expect(workflow).not.toContain("pnpm build");
    expect(workflow).not.toContain("git+file:");
    expect(workflow).not.toContain("allow-build");
    expect(workflow).not.toContain("npm publish");
    expect(workflow).not.toContain("registry.npmjs.org");
    expect(nativePackage.files).toContain("LICENSE");
  });

  it("runs general CI for main pushes, pull requests and manual dispatch", () => {
    const source = readRepositoryFile(".github/workflows/ci.yml");
    const workflow = YAML.parse(source);
    const targets = JSON.parse(
      readRepositoryFile("contracts/product/v1/native-targets.json"),
    );
    expect(workflow.jobs.verify.strategy.matrix["node-version"]).toEqual(
      targets.distribution.nodeMajors,
    );
    expect(workflow.on?.push).toEqual({ branches: ["main"] });
    expect(workflow.on?.pull_request).toBeDefined();
    expect(workflow.on).toHaveProperty("workflow_dispatch");
    expect(source).toContain(
      "macOS and Windows are intentionally omitted to reduce CI compute cost",
    );
  });
});

describe("scheduled calendar recovery", () => {
  const workflow = YAML.parse(
    readRepositoryFile(".github/workflows/contract-drift.yml"),
  );
  const { check, "calendar-issue": issue } = workflow.jobs;

  it("checks the calendar before credentialed calls and skips dry runs", () => {
    const index = check.steps.findIndex(
      (step: { id?: string }) => step.id === "calendar",
    );
    expect(index).toBeGreaterThanOrEqual(0);
    expect(check.steps[index]).toMatchObject({
      if: "github.event_name == 'schedule' || !inputs.dry_run",
      env: { KRX_CALENDAR_CHECK: "${{ inputs.calendar_check }}" },
      run: "node scripts/release-calendar.mjs scheduled",
    });
    expect(check.steps[index]).not.toHaveProperty("continue-on-error");
    expect(
      check.steps.findIndex(
        (step: { env?: { KRX_API_KEY?: string } }) => step.env?.KRX_API_KEY,
      ),
    ).toBeGreaterThan(index);
    expect(check.outputs.calendar).toBe("${{ steps.calendar.outcome }}");
  });

  it("limits issue writes to a separate job for completed calendar checks on main", () => {
    expect(workflow.permissions).toEqual({ contents: "read" });
    expect(check.permissions).toBeUndefined();
    expect(issue.needs).toBe("check");
    expect(issue.permissions).toEqual({ issues: "write" });
    expect(issue.if).toBe(
      "always() && github.ref == 'refs/heads/main' && (needs.check.outputs.calendar == 'failure' || needs.check.outputs.calendar == 'success')",
    );
    expect(issue.steps).toHaveLength(1);
    expect(issue.steps[0].uses).toBeUndefined();
    expect(JSON.stringify(issue)).not.toContain("secrets.");
  });
});
