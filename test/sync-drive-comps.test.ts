import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("Drive sync does not commit sample comps.json after npm test", () => {
  const script = path.join(path.dirname(fileURLToPath(import.meta.url)), "sync_drive_comps.py");
  const result = spawnSync("python3", [script], { encoding: "utf8" });
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
});
