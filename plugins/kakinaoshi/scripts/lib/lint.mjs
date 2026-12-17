import { join } from "node:path";
import { createLinter, loadTextlintrc } from "textlint";

const MARKDOWN_EXTENSIONS = /\.(md|markdown)$/i;

/**
 * Markdown は構造を解釈させてコードブロックを除き、それ以外の拡張子はコメントや文字列も拾えるようテキストとして読む。
 */
const virtualPathFor = (filePath) => (MARKDOWN_EXTENSIONS.test(filePath) ? "kakinaoshi.md" : "kakinaoshi.txt");

const SENTENCE_END = /[。！？!?\n]/;

/** index の位置を含む文を、句点・感嘆符・疑問符・改行で区切って返す。 */
const sentenceAt = (text, index) => {
  let start = index;
  while (start > 0 && !SENTENCE_END.test(text[start - 1])) {
    start -= 1;
  }
  let end = index;
  while (end < text.length && !SENTENCE_END.test(text[end])) {
    end += 1;
  }
  const includesTerminator = end < text.length && text[end] !== "\n";
  return text.slice(start, includesTerminator ? end + 1 : end).trim();
};

export const createChecker = async ({ pluginRoot, configPath }) => {
  // hook は利用者のプロジェクトで動くため、ルールはプラグインの node_modules から読む。
  const descriptor = await loadTextlintrc({
    configFilePath: configPath,
    node_modulesDir: join(pluginRoot, "node_modules"),
  });
  const linter = createLinter({ descriptor });

  /** 文章を点検し、指摘ごとに文章の中での行番号と、指摘のある文を返す。 */
  return async (text, filePath) => {
    if (text === "") {
      return [];
    }
    const result = await linter.lintText(text, virtualPathFor(filePath));
    return result.messages.map((message) => ({
      message: message.message,
      line: message.line,
      sentence: sentenceAt(text, message.range[0]),
    }));
  };
};
