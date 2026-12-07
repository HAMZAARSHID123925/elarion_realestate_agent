import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setupEnvironment } from "../../scripts/setup-environment.mjs";

test("setup copies the template once and never overwrites an existing environment file", () => {
  const directory = mkdtempSync(join(tmpdir(), "unitrally-env-test-"));
  try {
    writeFileSync(
      join(directory, ".env.example"),
      "DATABASE_URL=\nDATABASE_URL_DIRECT=\n",
    );
    assert.match(setupEnvironment(directory), /Created/);
    assert.equal(
      readFileSync(join(directory, ".env.local"), "utf8"),
      "DATABASE_URL=\nDATABASE_URL_DIRECT=\n",
    );
    const existing = "# synthetic preservation marker\nDATABASE_URL=\n";
    writeFileSync(join(directory, ".env.local"), existing);
    assert.match(setupEnvironment(directory), /preserved unchanged/);
    assert.equal(readFileSync(join(directory, ".env.local"), "utf8"), existing);
  } finally {
    rmSync(directory, { recursive: true });
  }
});
