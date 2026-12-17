#!/usr/bin/env node
// PostToolUse の hook。Claude Code がファイルに書き込んだ日本語のうち、新しく書いた部分だけを点検する。
// 点検できない状況（依存パッケージがない、入力の形が違うなど）では、書き込みの邪魔をしないよう何も出力せずに終わる。
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import * as personalDictionary from "./lib/personal-dictionary.mjs";

const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), "..");

const readStdin = async () => {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
};

const realpathOrSelf = (path) => (existsSync(path) ? realpathSync(path) : resolve(path));

const isInside = (path, dir) => path === dir || path.startsWith(dir + sep);

/** 避ける語そのものが書いてあるファイルは、点検すると必ず指摘されるため対象から外す。 */
const isExcluded = (filePath, dictionaryPaths) => {
  const target = realpathOrSelf(filePath);
  return isInside(target, realpathOrSelf(pluginRoot)) || dictionaryPaths.some((path) => target === realpathOrSelf(path));
};

/** 引き継ぎに失敗しても点検は続け、原因を利用者に知らせる。 */
const migrate = (personal) => {
  try {
    personal.migratePersonalDictionary();
    return null;
  } catch (error) {
    return `個人の辞書を ${personal.personalDictionaryPath()} にコピーできませんでした（${error.message}）`;
  }
};

/** 書き込んだ部分がファイルの何行目から始まるかを返す。見つからなければ null。 */
const startLineInFile = (filePath, text) => {
  try {
    const content = readFileSync(filePath, "utf8");
    const index = content.indexOf(text);
    return index === -1 ? null : content.slice(0, index).split("\n").length;
  } catch {
    return null;
  }
};

const loadModules = async () => {
  try {
    const [input, dictionary, lint, compare, report, baseline] = await Promise.all([
      import("./lib/input.mjs"),
      import("./lib/dictionary.mjs"),
      import("./lib/lint.mjs"),
      import("./lib/compare.mjs"),
      import("./lib/report.mjs"),
      import("./lib/baseline.mjs"),
    ]);
    return { input, dictionary, lint, compare, report, baseline };
  } catch {
    // 依存パッケージがまだ入っていない。
    return null;
  }
};

const findNewFindings = async ({ modules, check, target }) => {
  const findings = [];
  for (const piece of target.pieces) {
    const before = piece.before ?? modules.baseline.readCommittedContent(target.filePath);
    const added = modules.compare.subtractFindings(
      await check(piece.after, target.filePath),
      await check(before, target.filePath),
    );
    if (added.length === 0) {
      continue;
    }
    const startLine = target.toolName === "NotebookEdit" ? null : startLineInFile(target.filePath, piece.after);
    findings.push(
      ...added.map((finding) => ({
        ...finding,
        fileLine: startLine === null ? null : startLine + finding.line - 1,
      })),
    );
  }
  return findings;
};

const run = async () => {
  const raw = await readStdin();
  const migrationWarning = migrate(personalDictionary);
  const modules = await loadModules();
  if (modules === null) {
    return null;
  }
  const target = modules.input.parseHookInput(raw);
  const dictionaryPaths = [personalDictionary.personalDictionaryPath(), personalDictionary.formerPersonalDictionaryPath()];
  if (target === null || isExcluded(target.filePath, dictionaryPaths)) {
    return null;
  }
  const { configPath, warning } = modules.dictionary.prepareConfig({
    pluginRoot,
    dataDir: process.env.CLAUDE_PLUGIN_DATA,
  });
  const check = await modules.lint.createChecker({ pluginRoot, configPath });
  const findings = await findNewFindings({ modules, check, target });

  const output = {};
  if (findings.length > 0) {
    output.decision = "block";
    output.reason = modules.report.formatReport(target.filePath, findings);
  }
  const warnings = [migrationWarning, warning].filter((message) => message !== null);
  if (warnings.length > 0) {
    output.systemMessage = `kakinaoshi: ${warnings.join("\n")}`;
  }
  return Object.keys(output).length === 0 ? null : output;
};

try {
  const output = await run();
  if (output !== null) {
    process.stdout.write(JSON.stringify(output));
  }
} catch (error) {
  // 点検の失敗で書き込みの流れを止めない。原因を追えるよう、デバッグ用の環境変数があるときだけ表示する。
  // 終了コード 0 の標準エラーは画面に表示されないため、1 で終えて hook のエラーとして表示させる。
  if (process.env.KAKINAOSHI_DEBUG) {
    process.stderr.write(`kakinaoshi: ${error.stack ?? error}\n`);
    process.exit(1);
  }
}
process.exit(0);
