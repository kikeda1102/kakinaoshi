import { filesOfPatch } from "./patch.mjs";
import { z } from "zod";
import { findHeredocWrites } from "./heredoc.mjs";

// ツールの入力に項目が増えても点検を止めないよう、知らない項目は通す。
const editSchema = z.looseObject({
  old_string: z.string(),
  new_string: z.string(),
  replace_all: z.boolean().optional(),
});

const hookInputSchema = z.looseObject({
  tool_name: z.string(),
  cwd: z.string().optional(),
  tool_input: z.looseObject({
    file_path: z.string().optional(),
    notebook_path: z.string().optional(),
    content: z.string().optional(),
    old_string: z.string().optional(),
    new_string: z.string().optional(),
    replace_all: z.boolean().optional(),
    edits: z.array(editSchema).optional(),
    new_source: z.string().optional(),
    command: z.string().optional(),
  }),
  // Write の結果には書き換え前の中身が入る。新しいファイルでは null になる。
  tool_response: z.looseObject({ originalFile: z.string().nullable().optional() }).optional().catch(undefined),
});

const JAPANESE_PATTERN = /[\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Han}]/u;

export const containsJapanese = (text) => JAPANESE_PATTERN.test(text);

/**
 * Write で上書きされる前の中身を返す。結果に含まれていなければ null を返し、呼び出し側で git から探す。
 */
const writeBaseline = (toolResponse) => {
  const originalFile = toolResponse?.originalFile;
  if (originalFile === undefined) {
    return null;
  }
  return originalFile ?? "";
};

const editsOf = (toolName, toolInput) => {
  if (toolName === "MultiEdit") {
    return toolInput.edits ?? [];
  }
  return toolInput.new_string === undefined
    ? []
    : [{ old_string: toolInput.old_string ?? "", new_string: toolInput.new_string, replace_all: toolInput.replace_all }];
};

/**
 * 書き込みの前後の文章を、点検する単位ごとに取り出す。
 * before が null のものは、呼び出し側で比べる相手を探す。
 */
const extractPieces = (toolName, toolInput, toolResponse) => {
  switch (toolName) {
    case "Write":
      return toolInput.content === undefined ? [] : [{ before: writeBaseline(toolResponse), after: toolInput.content }];
    case "Edit":
    case "MultiEdit":
      return editsOf(toolName, toolInput).map((edit) => ({ before: edit.old_string, after: edit.new_string }));
    case "NotebookEdit":
      // セルの削除では new_source が来ない。書き換え前のセルの内容は入力に含まれないため、全体を対象にする。
      return toolInput.new_source === undefined ? [] : [{ before: "", after: toolInput.new_source }];
    default:
      return [];
  }
};

const filesOfHeredocs = (writes) =>
  [...new Set(writes.map((write) => write.filePath))].map((filePath) => {
    const group = writes.filter((write) => write.filePath === filePath);
    return {
      filePath,
      append: group.every((write) => write.append),
      pieces: group.map((write) => ({ before: write.append ? "" : null, after: write.body })),
    };
  });

/** 書き込み先のファイルごとに、点検する単位をまとめる。 */
const extractFiles = ({ tool_name: toolName, tool_input: toolInput, tool_response: toolResponse, cwd }) => {
  if (toolName === "apply_patch") {
    return filesOfPatch(toolInput.command ?? "", cwd ?? process.cwd());
  }
  if (toolName === "Bash") {
    return filesOfHeredocs(findHeredocWrites(toolInput.command ?? "", cwd ?? process.cwd()));
  }
  const filePath = toolInput.file_path ?? toolInput.notebook_path;
  if (filePath === undefined) {
    return [];
  }
  const edits = toolName === "Edit" || toolName === "MultiEdit" ? editsOf(toolName, toolInput) : [];
  const originalFile = toolResponse?.originalFile ?? null;
  return [{ filePath, edits, originalFile, pieces: extractPieces(toolName, toolInput, toolResponse) }];
};

/**
 * hook の標準入力を検証し、点検に必要な情報だけを返す。対象外なら null を返す。
 */
export const parseHookInput = (raw) => {
  const parsed = hookInputSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) {
    return null;
  }
  const files = extractFiles(parsed.data)
    .map((file) => ({ ...file, pieces: file.pieces.filter((piece) => containsJapanese(piece.after)) }))
    .filter((file) => file.pieces.length > 0);
  return files.length === 0 ? null : { toolName: parsed.data.tool_name, files };
};
