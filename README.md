# kakinaoshi

AI が書く日本語に登場しやすい不自然な表現を、Claude Code が文章を書き込むたびに点検する Claude Code プラグインです。
書き終えた文章を推敲するのではなく、ファイルへの書き込みのたびに新しく書いた部分だけを点検し、見つかった表現を Claude に伝えて書き直させます。

状況: 運用中

## 名前の変更

このプラグインの旧名は tenaoshi です。別のプラグインやパッケージと名前が重なっていたため、v2.0.0 で kakinaoshi に改名しました。旧名でインストールした方は、次のコマンドで入れ直してください。

```sh
claude plugin uninstall tenaoshi@tenaoshi
claude plugin marketplace remove tenaoshi
claude plugin marketplace add kikeda1102/kakinaoshi
claude plugin install kakinaoshi@kakinaoshi
```

個人の辞書は、最初の点検のときに `~/.config/tenaoshi/dictionary.json` から `~/.config/kakinaoshi/dictionary.json` へコピーします。古いファイルは残ります。環境変数の `TENAOSHI_DEBUG` は `KAKINAOSHI_DEBUG` に変わりました。

## できること

- Claude Code が Write、Edit、MultiEdit、NotebookEdit でファイルに書き込むたびに、新しく書いた部分の日本語を点検します
- もとからある文章は指摘しません。Edit では置き換える前の文章と比べ、Write では上書きする前の中身と比べます
- 拡張子を問わず点検します。コードのコメントや UI の文字列の中の日本語も対象です。Markdown ではコードブロックを除きます
- 見つかった表現は、避ける理由と言い換え例を添えて Claude に伝えます。書き込みは止めません
- 判定には [textlint](https://github.com/textlint/textlint) と [textlint-rule-preset-ai-words-ja](https://github.com/p1ass/textlint-rule-preset-ai-words-ja) を使います

デフォルトの辞書には次の表現が入っています。

- 「静かに」を「壊れる」「止まる」などに付けたたとえ（「静かに閉める」のような普通の用法は対象外です）
- 「効く」（「効きます」「効かない」などの活用形を含みます）
- 「正本」
- 「〜だけ。」で終わる文
- 「出る」（「出やすい」「出ている」などの活用形を含みます）
- 「既定」
- 「数字を積む」（「数字を積んでいく」などの活用形を含みます）
- 「傷」（ファイルやデータの壊れ方の比喩として）
- 「印」（画面の要素の呼び方として）
- 「画面が出る」（「画面が出ます」などの活用形を含みます）
- 「警告が出る」（「警告が出ます」などの活用形を含みます）
- 「連携が切れる」（「連携が切れた」などの活用形を含みます）
- 「スペースを打つ」（「スペースを打って」などの活用形を含みます）
- 「〜してください？」（依頼の文の後ろに「？」を付けたもの）
- 「移る」（「そこまで移ります」「別のチームに移ります」などの活用形を含みます）
- 「〜まで入っている」（「仕組みまで入っています」などの活用形を含みます）
- 「動き」（ソフトウェアの振る舞いを指す呼び方として）
- 「ワークスペースを閉じる」（ワークツリー、作業用のフォルダ、ブランチを消す意味の「閉じる」。「ダイアログを閉じる」のような普通の用法は対象外です）

## 必要なもの

- Claude Code
- Node.js 20 以降（`node` コマンドが PATH から実行できること）

## インストール

Claude Code の外のターミナルで、次の2つのコマンドを実行します。

```sh
claude plugin marketplace add kikeda1102/kakinaoshi
claude plugin install kakinaoshi@kakinaoshi
```

Claude Code の中では、`/plugin marketplace add kikeda1102/kakinaoshi` のあとに `/plugin install kakinaoshi@kakinaoshi` を実行しても同じです。

インストールのときに、Claude Code が依存パッケージ（textlint など）をプラグインのフォルダに入れます。インストールしたあとは、Claude Code を起動し直すか `/reload-plugins` を実行してください。

## 使い方

インストールすると、設定なしで動きます。Claude Code が日本語を書き込んで指摘があると、Claude に次のような文面が届き、Claude が該当する部分を書き直します。

```
kakinaoshi: AI が書く日本語に多い表現を見つけました。

- docs/setup.md:12「この設定が効く。」
  「効く」を設定や変更の効果に使うのは、AI が書く文章に多い表現です。「反映される」「有効になる」「〜が速くなる」のように、何が起きるかを書いてください。

今回書き込んだ部分だけを直してください。もとからある文章は変えないでください。
普通の意味で使っている場合（「静かに閉める」「薬が効く」など）は、直さなくて構いません。
```

チャットの返答とコミットメッセージは点検しません。

## 個人の辞書

`~/.config/kakinaoshi/dictionary.json` に、避けたい表現を足せます（`XDG_CONFIG_HOME` を設定している場合は `$XDG_CONFIG_HOME/kakinaoshi/dictionary.json`）。デフォルトの辞書と合わせて点検します。プラグインの外に置くので、更新しても消えません。

Claude Code に「この表現は今後使わないで」のように伝えると、kakinaoshi のスキルが理由と言い換え例を付けてこの辞書に追記します。自分で書く場合の形式は次のとおりです。

```json
{
  "entries": [
    {
      "message": "「醸成」は硬く、日常の文章ではあまり使いません。「育てる」「作る」のように言い換えてください。",
      "tokens": [{ "pos": "名詞", "basic_form": "醸成" }]
    }
  ]
}
```

- `message` は、指摘のときに Claude に伝える文です
- `tokens` は、形態素ごとの条件の並びです。書き方は [textlint-rule-preset-ai-words-ja の辞書ファイルの説明](https://github.com/p1ass/textlint-rule-preset-ai-words-ja#辞書ファイルの書き方) を参照してください
- 辞書の JSON が壊れている場合は、デフォルトの辞書だけで点検し、そのことを画面に表示します

## 更新と削除

```sh
claude plugin update kakinaoshi@kakinaoshi
claude plugin uninstall kakinaoshi@kakinaoshi
```

## 動かないとき

- 依存パッケージが入っていない場合、kakinaoshi は何も指摘せずに書き込みを通します。`claude plugin list` で kakinaoshi に注意書きが表示されていないかを確かめてください
- Node.js が見つからない場合は、書き込みのたびに hook のエラーが表示されます。書き込み自体は止まりません
- 点検の途中で起きたエラーを表示するには、環境変数 `KAKINAOSHI_DEBUG=1` を設定して Claude Code を起動します

## ライセンス

MIT
