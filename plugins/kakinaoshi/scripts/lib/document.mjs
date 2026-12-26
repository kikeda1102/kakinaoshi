// 箇条書きの点検は、見出しやコードブロックなどの前後の文脈が必要なため、書き込みの前後のファイル全体を比べる。
import { readFileSync } from "node:fs";
import { readCommittedContent } from "./baseline.mjs";

export const readIfExists = (filePath) => {
  try {
    return readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
};

/** 置き換えを後ろから順に戻して、編集する前の中身を組み立てる。 */
const undoEdits = (content, edits) =>
  edits.reduceRight((text, { old_string: before, new_string: after, replace_all: replaceAll }) => {
    if (after === "") {
      return text;
    }
    // 置き換え後の文字列に含まれる「$」を特殊な指定と解釈させないため、関数で渡す。
    return replaceAll ? text.replaceAll(after, () => before) : text.replace(after, () => before);
  }, content);

const removeBodies = (content, pieces) => pieces.reduce((text, piece) => text.replace(piece.after, () => ""), content);

/** 書き込みの前後のファイル全体を、比べる組の一覧で返す。ファイルを読めないときは、書き込んだ部分だけを比べる。 */
export const documentPairs = (toolName, file) => {
  const content = toolName === "NotebookEdit" ? null : readIfExists(file.filePath);
  if (content === null || toolName === "Write") {
    return file.pieces.map((piece) => ({ before: piece.before ?? readCommittedContent(file.filePath), after: piece.after }));
  }
  if (toolName === "Bash") {
    const before = file.append ? removeBodies(content, file.pieces) : readCommittedContent(file.filePath);
    return [{ before, after: content }];
  }
  // Edit の結果に編集前の中身が含まれないときだけ、置き換えを戻して組み立てる。
  return [{ before: file.originalFile ?? undoEdits(content, file.edits), after: content }];
};
