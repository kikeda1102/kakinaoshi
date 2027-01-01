# kakinaoshi

Claude Code と Codex がファイルに書き込んだ日本語を点検するプラグインです。
新しく書いた部分から AI が使いがちな不自然な表現を見つけ、理由と言い換え例をモデルに伝えます。

状況: 運用中

## 名前の変更

このプラグインの旧名は tenaoshi です。別のプラグインやパッケージと名前が重なっていたため、v2.0.0 で kakinaoshi に改名しました。旧名でインストールした方は、次のコマンドで入れ直してください。1 行目で旧名のプラグインも削除されます。

```sh
claude plugin marketplace remove tenaoshi
claude plugin marketplace add kikeda1102/kakinaoshi
claude plugin install kakinaoshi@kakinaoshi
```

個人の辞書は、最初の点検のときに `~/.config/tenaoshi/dictionary.json` から `~/.config/kakinaoshi/dictionary.json` へコピーします。古いファイルは残ります。環境変数の `TENAOSHI_DEBUG` は `KAKINAOSHI_DEBUG` に変わりました。

## できること

- Codex では `apply_patch` で追加した行と置き換えた行を点検します
- Claude Code が Write、Edit、MultiEdit、NotebookEdit でファイルに書き込むたびに、新しく書いた部分の日本語を点検します
- もとからある文章は指摘しません。Edit では置き換える前の文章と比べ、Write では上書きする前の中身と比べます
- Bash のヒアドキュメント（`cat` や `tee`）でファイルに書いた文章も点検します
- 拡張子を問わず点検します。コードのコメントや UI の文字列の中の日本語も対象です。Markdown ではコードブロックを除きます
- 箇条書きの文に「何が」「何は」「何を」がない場合も指摘します（[箇条書きの点検](#箇条書きの点検)）
- 見つかった表現は、避ける理由と言い換え例を添えてモデルに伝えます。書き込みは止めません
- 判定には [textlint](https://github.com/textlint/textlint) と [textlint-rule-preset-ai-words-ja](https://github.com/p1ass/textlint-rule-preset-ai-words-ja) を使います

デフォルトの辞書には次の表現が入っています。

- 「`静かに`」を「`壊れる`」「`止まる`」などに付けたたとえ（「`静かに閉める`」のような普通の用法は対象外です）
- 「`効く`」（「`効きます`」「`効かない`」などの活用形を含みます）
- 「`正本`」
- 「`〜だけ。`」で終わる文
- 「`出る`」（「`出やすい`」「`出ている`」などの活用形を含みます）
- 「`既定`」
- 「`数字を積む`」（「`数字を積んでいく`」などの活用形を含みます）
- 「`傷`」（ファイルやデータの壊れ方の比喩として）
- 「`印`」（画面の要素の呼び方として）
- 「`画面が出る`」（「`画面が出ます`」などの活用形を含みます）
- 「`警告が出る`」（「`警告が出ます`」などの活用形を含みます）
- 「`連携が切れる`」（「`連携が切れた`」などの活用形を含みます）
- 「`スペースを打つ`」（「`スペースを打って`」などの活用形を含みます）
- 「`〜してください？`」（依頼の文の後ろに「`？`」を付けたもの）
- 「`移る`」（「`そこまで移ります`」「`別のチームに移ります`」などの活用形を含みます）
- 「`〜まで入っている`」（「`仕組みまで入っています`」などの活用形を含みます）
- 「`動き`」（ソフトウェアの振る舞いを指す呼び方として）
- 「`ワークスペースを閉じる`」（ワークツリー、作業用のフォルダ、ブランチを消す意味の「`閉じる`」。「`ダイアログを閉じる`」のような普通の用法は対象外です）

## 箇条書きの点検

「曲ごとに選べます」のように、1 行だけを読んでも何の話かがわからない箇条書きを指摘します。次の条件をすべて満たす項目が対象です。

- 「・」「-」「*」「+」「1.」などで始まる行である（コードのファイルでは「・」で始まる行だけ）
- 最初の文が「〜ます」「〜ません」の形で終わる
- 最初の文に「は」「が」「を」「も」「について」「しか」「か」がない（丸括弧と鉤括弧の中の語は数えません）

次の項目は指摘しません。

- 常体や名詞で終わる項目、「〜してください」のような依頼、「〜しました」のような報告
- 「ラベル: 説明」の形の項目、タスクリスト、見出し、コードブロック、変更履歴
- 手順や指示とみなした項目の「〜します」。番号付きの項目、「使い方」「手順」などの見出しの下の項目、「〜たら」「〜すると」などの条件を含む項目、`CLAUDE.md` やスキルのような指示のファイルの項目が当てはまります。これらの項目でも「できます」「選べます」「されます」は指摘します

ふつうの段落の文は、前の文から補えることが多いため対象にしていません。

## 必要なもの

- Claude Code または Codex CLI（0.179.0 で確認）
- Node.js 20 以降（`node` コマンドが PATH から実行できること）

## インストール

### Codex CLI

ターミナルで次のコマンドを実行します。Codex CLI では、プラグインを追加したあとに npm で依存パッケージをインストールします。

```sh
codex plugin marketplace add kikeda1102/kakinaoshi
codex plugin add kakinaoshi@kakinaoshi
npm ci --no-bin-links --prefix "${CODEX_HOME:-$HOME/.codex}/plugins/cache/kakinaoshi/kakinaoshi/2.1.1"
```

Codex を起動し、`/hooks` で kakinaoshi の `PostToolUse` の内容を確認して信頼します。承認するまでは自動点検が実行されません。`/skills` で `kakinaoshi:kakinaoshi` を確認できます。

- Codex では `apply_patch` と Bash のヒアドキュメントが対象です。Claude Code の Write、Edit、MultiEdit、NotebookEdit に個別に対応するイベントは使いません。MCP ツールでの書き込みは対象外です。
- `apply_patch` では、連続する削除行と追加行を比べます。削除だけの変更やファイル名だけの変更は点検しません。Markdown のコードブロックの途中だけを変更すると、辞書の点検でコード内の表現を指摘することがあります。
- 指摘はツールの結果と一緒にモデルへ渡します。書き込みは取り消しません。指摘を受けて書き直すかどうかはモデルが判断します。

### Codex CLI での更新と復旧

Codex CLI 0.180.0 では、プラグイン内にシンボリックリンクがあるとフックが実行されません。kakinaoshi 2.1.1 からは同梱の `.npmrc` で npm によるリンクの作成を無効にしています。

通常の更新時も、`Hook failed` に続いて `unsupported plugin entry type` と `node_modules/.bin/` を含むパスが表示された場合も、次のコマンドを実行してください。

```sh
codex plugin marketplace upgrade kakinaoshi
codex plugin add kakinaoshi@kakinaoshi
npm ci --no-bin-links --prefix "${CODEX_HOME:-$HOME/.codex}/plugins/cache/kakinaoshi/kakinaoshi/2.1.1"
```

Codex を再起動し、`/hooks` で kakinaoshi の再承認が必要か確認してください。削除には `codex plugin remove kakinaoshi@kakinaoshi` を使います。

### Claude Code

Claude Code の外のターミナルで、次の2つのコマンドを実行します。

```sh
claude plugin marketplace add kikeda1102/kakinaoshi
claude plugin install kakinaoshi@kakinaoshi
```

Claude Code の中では、`/plugin marketplace add kikeda1102/kakinaoshi` のあとに `/plugin install kakinaoshi@kakinaoshi` を実行しても同じです。

インストールのときに、Claude Code が依存パッケージ（textlint など）をプラグインのフォルダに入れます。インストールしたあとは、Claude Code を起動し直すか `/reload-plugins` を実行してください。

## 使い方

日本語を書き込んで指摘があると、モデルに次のような文面が届きます。

```
kakinaoshi: AI が書く日本語に多い表現を見つけました。

- docs/setup.md:12「この設定が効く。」
  「効く」を設定や変更の効果に使うのは、AI が書く文章に多い表現です。「反映される」「有効になる」「〜が速くなる」のように、何が起きるかを書いてください。

今回書き込んだ部分だけを直してください。もとからある文章は変えないでください。
普通の意味で使っている場合（「静かに閉める」「薬が効く」など）は、直さなくて構いません。
```

チャットの返答とコミットメッセージは点検しません。Bash で点検するのはヒアドキュメントだけです。`echo` や `printf` で書いた文章、Python などのスクリプトの中から書いたファイル、変数を含むパスへの書き込みは点検しません。

## 文章を渡して点検する

投稿文や字幕の案のように、ファイルに書く前の文章は次のコマンドで点検できます。ファイルを指定しなければ標準入力を読みます。指摘がなければ終了コード 0、あれば 1、点検できなければ 2 で終わります。

```sh
node plugins/kakinaoshi/scripts/lint-text.mjs draft.md
```

字幕のように行頭の記号がない文章は、`--each-line` を付けると 1 行を箇条書きの 1 項目とみなして点検します。上のコマンドは、このリポジトリのフォルダで `npm ci --prefix plugins/kakinaoshi` を実行したあとに使う場合の書き方です。Claude Code と Codex では、kakinaoshi のスキルがプラグインのフォルダにある同じコマンドを使います。

## 個人の辞書

`~/.config/kakinaoshi/dictionary.json` に、避けたい表現を足せます（`XDG_CONFIG_HOME` を設定している場合は `$XDG_CONFIG_HOME/kakinaoshi/dictionary.json`）。デフォルトの辞書と合わせて点検します。プラグインの外に置くので、更新しても消えません。

Claude Code と Codex は同じ個人の辞書を読みます。どちらでも「この表現は今後使わないで」のように伝えると、kakinaoshi のスキルが理由と言い換え例を付けてこの辞書に追記します。自分で書く場合の形式は次のとおりです。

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

- `message` は、指摘のときにモデルに伝える文です
- `tokens` は、形態素ごとの条件の並びです。書き方は [textlint-rule-preset-ai-words-ja の辞書ファイルの説明](https://github.com/p1ass/textlint-rule-preset-ai-words-ja#辞書ファイルの書き方) を参照してください
- 辞書の JSON が壊れている場合は、デフォルトの辞書だけで点検し、そのことを画面に表示します

## Claude Code での更新と削除

```sh
claude plugin update kakinaoshi@kakinaoshi
claude plugin uninstall kakinaoshi@kakinaoshi
```

## 動かないとき

- 依存パッケージが入っていない場合、kakinaoshi は何も指摘せずに書き込みを通します。`claude plugin list` で kakinaoshi に注意書きが表示されていないかを確かめてください
- Node.js が見つからない場合は、書き込みのたびに hook のエラーが表示されます。書き込み自体は止まりません
- 点検の途中で起きたエラーを表示するには、環境変数 `KAKINAOSHI_DEBUG=1` を設定して Claude Code または Codex を起動します

## ライセンス

MIT
