import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { it } from "node:test";
import { fileURLToPath } from "node:url";

const checkEntries = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    assert.ok(!entry.isSymbolicLink(), `Codex が読み込めないシンボリックリンク: ${path}`);
    if (entry.isDirectory()) {
      checkEntries(path);
    }
  }
};

it("インストールした依存パッケージにシンボリックリンクがない", () => {
  checkEntries(fileURLToPath(new URL("../node_modules/", import.meta.url)));
});
