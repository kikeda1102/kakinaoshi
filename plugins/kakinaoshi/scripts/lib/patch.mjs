import { resolve } from "node:path";

// apply_patch の連続した削除・追加行を、Edit と同じ置換の組に変換する。
export const filesOfPatch = (command, cwd) => {
  const lines = command.trim().split(/\r?\n/);
  if (lines.shift() !== "*** Begin Patch" || lines.pop() !== "*** End Patch") {
    return [];
  }
  const files = [];
  let file;
  let removed = [];
  let added = [];
  const flush = () => {
    if (file && added.length > 0) {
      const before = removed.join("\n");
      const after = added.join("\n");
      file.edits.push({ old_string: before, new_string: after });
      file.pieces.push({ before, after });
    }
    removed = [];
    added = [];
  };

  for (const line of lines) {
    if (line.startsWith("+")) {
      added.push(line.slice(1));
    } else if (line.startsWith("-")) {
      removed.push(line.slice(1));
    } else {
      flush();
      const header = /^\*\*\* (?:Add|Update) File: (.+)$/.exec(line);
      if (header) {
        file = { filePath: resolve(cwd, header[1]), edits: [], pieces: [] };
        files.push(file);
      } else if (line.startsWith("*** Delete File: ")) {
        file = undefined;
      } else if (file && line.startsWith("*** Move to: ")) {
        file.filePath = resolve(cwd, line.slice("*** Move to: ".length));
      }
    }
  }
  flush();
  return files;
};
