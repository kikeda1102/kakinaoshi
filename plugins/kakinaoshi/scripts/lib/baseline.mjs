import { execFileSync } from "node:child_process";
import { basename, dirname } from "node:path";

const GIT_TIMEOUT_MS = 5000;

/**
 * Write の結果に書き換え前の中身が含まれないときに、代わりに最後のコミットにあるファイルの中身を返す。
 * git で管理していない、またはまだコミットしていないファイルなら空文字を返し、全体を点検の対象にする。
 */
export const readCommittedContent = (filePath) => {
  try {
    return execFileSync("git", ["-C", dirname(filePath), "show", `HEAD:./${basename(filePath)}`], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: GIT_TIMEOUT_MS,
    });
  } catch {
    return "";
  }
};
