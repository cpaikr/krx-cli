import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import process from "node:process";

import { installedBinCommand } from "../package-smoke-command.mjs";
import { resolveNpmCommand } from "./npm-command.mjs";

const artifacts = resolve(process.argv[2]);
const archives = (await readdir(artifacts)).filter((name) =>
  name.endsWith(".tgz"),
);
assert.equal(archives.length, 1, "expected exactly one release archive");
const archive = resolve(artifacts, archives[0]);
const schemas = JSON.parse(
  await readFile(
    new URL("../../tests/compat/oracles/schema-all.json", import.meta.url),
    "utf8",
  ),
);
const expected = schemas.find(
  (schema) => schema.command === "stock.stk_bydd_trd",
);

const cwd = await mkdtemp(resolve(tmpdir(), "krx-smoke-"));
try {
  const options = { cwd, encoding: "utf8", timeout: 30000 };
  await writeFile(resolve(cwd, "package.json"), '{"private":true}');
  const npm = resolveNpmCommand();
  execFileSync(
    npm.command,
    [
      ...npm.argumentPrefix,
      "install",
      "--offline",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      archive,
    ],
    options,
  );

  const cli = installedBinCommand(cwd, "krx", ["schema", "stock_stk_bydd_trd"]);
  const schema = JSON.parse(execFileSync(cli.command, cli.args, options));
  assert.equal(schema.command, expected.command);
  assert.deepEqual(schema.responseFields, expected.responseFields);

  // Exit the consumer before cleanup so Windows can release the native DLL.
  const count = execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "-e",
      "import { KrxClient } from 'krx-cli'; console.log(new KrxClient({ apiKey: 'fixture' }).capabilities().length)",
    ],
    options,
  );
  assert.equal(count.trim(), String(schemas.length));
} finally {
  await rm(cwd, { recursive: true, maxRetries: 3, retryDelay: 100 });
}
process.stdout.write(
  `Installed CLI schema and Node capabilities passed for ${archives[0]}\n`,
);
