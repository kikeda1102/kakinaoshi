#!/usr/bin/env node
// 辞書の tokens を書くときに、文がどの形態素に分かれるかを確かめる。
// 使い方: node scripts/tokenize.mjs "確かめたい文"
import { tokenize } from "kuromojin";

const text = process.argv[2];
if (text === undefined) {
  process.stderr.write('使い方: node tokenize.mjs "確かめたい文"\n');
  process.exit(1);
}

const tokens = await tokenize(text);
for (const { surface_form, pos, pos_detail_1, basic_form } of tokens) {
  process.stdout.write(`${JSON.stringify({ surface_form, pos, pos_detail_1, basic_form })}\n`);
}
