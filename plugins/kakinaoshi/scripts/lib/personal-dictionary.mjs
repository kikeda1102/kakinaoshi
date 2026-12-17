// 依存パッケージがインストールされていなくても個人の辞書を引き継げるよう、Node.js の標準モジュールだけを使う。
import { constants, copyFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

/** 改名する前のプラグインの名前。個人の辞書の保存先に使っていた。 */
const FORMER_NAME = "tenaoshi";

const dictionaryPathFor = (name) => {
  const configHome = process.env.XDG_CONFIG_HOME || join(homedir(), ".config");
  return join(configHome, name, "dictionary.json");
};

/** プラグインの更新で消えないよう、個人の辞書はプラグインの外に置く。 */
export const personalDictionaryPath = () => dictionaryPathFor("kakinaoshi");

export const formerPersonalDictionaryPath = () => dictionaryPathFor(FORMER_NAME);

/**
 * 改名する前の場所にだけ個人の辞書がある場合は、いまの場所にコピーする。
 * 前のバージョンに戻しても使えるように、古いファイルは残す。いまの場所にファイルがあれば上書きしない。
 */
export const migratePersonalDictionary = () => {
  const path = personalDictionaryPath();
  const formerPath = formerPersonalDictionaryPath();
  if (existsSync(path) || !existsSync(formerPath)) {
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  try {
    copyFileSync(formerPath, path, constants.COPYFILE_EXCL);
  } catch (error) {
    // 並行して動く hook が先にコピーした。
    if (error.code !== "EEXIST") {
      throw error;
    }
  }
};
