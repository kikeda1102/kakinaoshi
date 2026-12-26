#!/usr/bin/env node
// 投稿文や字幕の案を、人に見せる前に点検するコマンド。標準入力かファイルの文章を点検する。
// 指摘がなければ終了コード 0、あれば 1、点検できなければ 2 で終わる。
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { migratePersonalDictionary } from "./lib/personal-dictionary.mjs";

const USAGE = "使い方: node lint-text.mjs [--each-line] [ファイル...]（ファイルがなければ標準入力を読みます）";
const EACH_LINE_OPTION = "--each-line";
const STDIN_NAME = "draft.md";
const EXIT_FOUND = 1;
const EXIT_FAILED = 2;

const pluginRoot = process.env.CLAUDE_PLUGIN_ROOT || resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** 字幕の案のように行頭の記号がない文章は、1 行を箇条書きの 1 項目とみなす。行番号は変わらない。 */
const asListItems = (text) =>
  text
    .split("\n")
    .map((line) => (line.trim() === "" || /^\s*([-*+#>|]|```|~~~|・|\d+[.)．）])/.test(line) ? line : `- ${line}`))
    .join("\n");

const readSources = (paths) =>
  paths.length === 0
    ? [{ filePath: STDIN_NAME, text: readFileSync(0, "utf8") }]
    : paths.map((filePath) => ({ filePath, text: readFileSync(filePath, "utf8") }));

const run = async (args) => {
  if (args.some((arg) => arg.startsWith("-") && arg !== EACH_LINE_OPTION)) {
    throw new Error(USAGE);
  }
  const eachLine = args.includes(EACH_LINE_OPTION);
  const sources = readSources(args.filter((arg) => arg !== EACH_LINE_OPTION));
  const [dictionary, lint, omission, report] = await Promise.all([
    import("./lib/dictionary.mjs"),
    import("./lib/lint.mjs"),
    import("./lib/omission.mjs"),
    import("./lib/report.mjs"),
  ]);
  migratePersonalDictionary();
  const { configPath, warning } = dictionary.prepareConfig({ pluginRoot, dataDir: process.env.CLAUDE_PLUGIN_DATA });
  if (warning !== null) {
    process.stderr.write(`kakinaoshi: ${warning}\n`);
  }
  const check = await lint.createChecker({ pluginRoot, configPath });
  const findings = [];
  for (const { filePath, text } of sources) {
    const found = [
      ...(await check(text, filePath)),
      // .srt のような拡張子では「- 」が箇条書きと認識されないため、--each-line では Markdown として読む。
      ...(await omission.findOmissions(...(eachLine ? [asListItems(text), STDIN_NAME] : [text, filePath]))),
    ];
    findings.push(...found.map((finding) => ({ ...finding, filePath, fileLine: finding.line })));
  }
  if (findings.length === 0) {
    return 0;
  }
  process.stdout.write(`${report.formatFindings(findings).join("\n")}\n`);
  return EXIT_FOUND;
};

try {
  process.exitCode = await run(process.argv.slice(2));
} catch (error) {
  process.stderr.write(`kakinaoshi: 点検できませんでした（${error.message}）\n`);
  process.exitCode = EXIT_FAILED;
}
