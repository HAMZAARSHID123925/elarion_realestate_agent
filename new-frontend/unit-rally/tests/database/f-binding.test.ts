import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
test("private binding is absent by default; isolated receipt expires, detects source drift and rejects production", () => {
  const output = execFileSync(
    process.execPath,
    [
      "--conditions=react-server",
      "--import",
      "tsx",
      fileURLToPath(new URL("../fixtures/f-binding-probe.ts", import.meta.url)),
    ],
    { encoding: "utf8", timeout: 30000 },
  );
  assert.match(output, /OFFLINE_BINDING_GATES_PASS/);
});
