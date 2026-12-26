// Bash のヒアドキュメントでファイルに書く文章を、コマンドの文字列から取り出す。
// すべての Bash の実行で読み込むため、依存パッケージを使わず、Node.js の標準モジュールだけで書く。
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";

const HEREDOC_START = /(?<!<)<<(-?)\s*(["']?)\\?([A-Za-z_]\w*)\2/g;
const SEGMENT_SEPARATOR = /&&|\|\||;/;
// 「git commit -m "$(cat <<EOF」のようにファイルに書かないものを除くため、cat と tee で始まる命令だけを対象にする。
const WRITER_COMMAND = /^\s*[({]?\s*(cat|tee)\b/;
const WORD = `("[^"]*"|'[^']*'|[^\\s;&|<>()]+)`;
const REDIRECT = new RegExp(`(?<![<>&\\d])(>>|>\\|?)\\s*${WORD}`);
const TEE = new RegExp(`\\btee\\s+((?:-{1,2}[\\w-]+\\s+)*)(?!-)${WORD}`);
const CHANGE_DIRECTORY = new RegExp(`^\\s*[({]?\\s*cd\\s+${WORD}`);

/** シェルを実行しないと決まらないパスは null を返す。 */
const resolvePath = (word, cwd) => {
  const unquoted = word.replace(/^(["'])(.*)\1$/, "$2");
  const expanded = unquoted.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, homedir());
  if (/[$`*?]/.test(expanded) || expanded.startsWith("/dev/")) {
    return null;
  }
  return resolve(cwd, expanded);
};

/**
 * hook が受け取る cwd は、コマンドの「cd」を実行したあとの場所のことがある。
 * 「cd」を適用した場所にファイルがなく、cwd の直下にあれば、そちらを書き込み先とする。
 */
const locate = (filePath, word, cwd) => {
  if (filePath === null || existsSync(filePath)) {
    return filePath;
  }
  const fromCwd = resolvePath(word, cwd);
  return existsSync(fromCwd) ? fromCwd : filePath;
};

const destinationOf = (segment, directory, cwd) => {
  const resolveWord = (word) => locate(resolvePath(word, directory), word, cwd);
  const tee = TEE.exec(segment);
  if (tee !== null) {
    return { filePath: resolveWord(tee[2]), append: /(^|\s)(-a|--append)\s/.test(tee[1]) };
  }
  const redirect = REDIRECT.exec(segment);
  return redirect === null ? null : { filePath: resolveWord(redirect[2]), append: redirect[1] === ">>" };
};

/**
 * ファイルに書くヒアドキュメントを、書き込み先、本文、追記かどうかの組で返す。
 * 変数を含むパスや、python などのスクリプトの中から書くファイルは拾えない。
 */
export const findHeredocWrites = (command, cwd) => {
  const lines = command.split("\n");
  const writes = [];
  let directory = cwd;
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    index += 1;
    const destinations = [];
    for (const segment of line.split(SEGMENT_SEPARATOR)) {
      const changed = CHANGE_DIRECTORY.exec(segment);
      if (changed !== null) {
        directory = resolvePath(changed[1], directory) ?? directory;
      }
      for (const [, dash, , delimiter] of segment.matchAll(HEREDOC_START)) {
        const destination = WRITER_COMMAND.test(segment) ? destinationOf(segment, directory, cwd) : null;
        destinations.push({ destination, delimiter, stripsTabs: dash === "-" });
      }
    }
    for (const { destination, delimiter, stripsTabs } of destinations) {
      const body = [];
      while (index < lines.length) {
        const bodyLine = stripsTabs ? lines[index].replace(/^\t+/, "") : lines[index];
        index += 1;
        if (bodyLine === delimiter) {
          break;
        }
        body.push(bodyLine);
      }
      if (destination !== null && destination.filePath !== null) {
        writes.push({ ...destination, body: body.map((bodyLine) => `${bodyLine}\n`).join("") });
      }
    }
  }
  return writes;
};
