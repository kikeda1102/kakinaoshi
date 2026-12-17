import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import { formerPersonalDictionaryPath, personalDictionaryPath } from "./personal-dictionary.mjs";

const dictionarySchema = z.looseObject({
  entries: z.array(
    z.looseObject({
      message: z.string(),
      tokens: z.array(z.record(z.string(), z.unknown())).min(1),
    }),
  ),
});

const HASH_LENGTH = 16;

const readDictionary = (path) => dictionarySchema.parse(JSON.parse(readFileSync(path, "utf8"))).entries;

/**
 * 個人の辞書を読む。ないときは空、壊れているときは警告を返してデフォルトの辞書だけで点検を続ける。
 */
const readPersonalDictionary = (path) => {
  if (!existsSync(path)) {
    return { entries: [], warning: null };
  }
  try {
    return { entries: readDictionary(path), warning: null };
  } catch (error) {
    return { entries: [], warning: `${path} を読めなかったため、デフォルトの辞書だけで点検しました（${error.message}）` };
  }
};

/**
 * 同じ内容のファイルがなければ書く。並行して動く hook が書きかけのファイルを読まないよう、別名で書いてから置き換える。
 */
const writeOnce = (dir, name, content) => {
  const path = join(dir, name);
  if (!existsSync(path)) {
    const temporaryPath = `${path}.${process.pid}.tmp`;
    writeFileSync(temporaryPath, content);
    renameSync(temporaryPath, path);
  }
  return path;
};

const hashOf = (content) => createHash("sha256").update(content).digest("hex").slice(0, HASH_LENGTH);

/**
 * ai-words-ja の dictionaryPath は1つのパスしか受け取らないため、デフォルトの辞書と個人の辞書を結合したファイルと、
 * それを指す textlint の設定ファイルを作り、設定ファイルのパスを返す。
 */
export const prepareConfig = ({ pluginRoot, dataDir }) => {
  const defaultEntries = readDictionary(join(pluginRoot, "dictionary.json"));
  // コピーに失敗した場合も語が抜けないように、そのときは改名する前の場所の辞書を読む。
  const currentPath = personalDictionaryPath();
  const personal = readPersonalDictionary(existsSync(currentPath) ? currentPath : formerPersonalDictionaryPath());
  const dictionaryContent = JSON.stringify({ entries: [...defaultEntries, ...personal.entries] });

  const outputDir = join(dataDir || tmpdir(), "kakinaoshi");
  mkdirSync(outputDir, { recursive: true });
  const dictionaryPath = writeOnce(outputDir, `dictionary-${hashOf(dictionaryContent)}.json`, dictionaryContent);

  const config = JSON.parse(readFileSync(join(pluginRoot, ".textlintrc.json"), "utf8"));
  config.rules["preset-ai-words-ja"]["no-ai-words"].dictionaryPath = dictionaryPath;
  const configContent = JSON.stringify(config);
  const configPath = writeOnce(outputDir, `textlintrc-${hashOf(configContent)}.json`, configContent);

  return { configPath, warning: personal.warning };
};
