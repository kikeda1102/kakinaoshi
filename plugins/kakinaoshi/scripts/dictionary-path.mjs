#!/usr/bin/env node
// 個人の辞書のパスを表示する。改名する前の場所に辞書がある場合は、先に引き継ぐ。
import { migratePersonalDictionary, personalDictionaryPath } from "./lib/personal-dictionary.mjs";

migratePersonalDictionary();
process.stdout.write(`${personalDictionaryPath()}\n`);
