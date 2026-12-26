import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { findHeredocWrites } from "../scripts/lib/heredoc.mjs";
import { findOmissions } from "../scripts/lib/omission.mjs";

const NG_ITEMS = [
  "曲ごとに選べます（初期設定はオフ）",
  "曲ごとにオンにできます",
  "フォローと一緒に指定できます",
  "編集画面でチェックして保存します",
];
const OK_ITEM = "Like の条件は、アーティストが曲ごとに設定できます";

const sentencesOf = async (text, filePath = "a.md") => (await findOmissions(text, filePath)).map((finding) => finding.sentence);

const assertNotFlagged = async (text, filePath) => assert.deepEqual(await sentencesOf(text, filePath), []);

describe("箇条書きの「何が」「何は」「何を」の省略", () => {
  it("主語も目的語もない項目を指摘し、主語がある項目は指摘しない", async () => {
    const text = [...NG_ITEMS, OK_ITEM].map((item) => `・${item}`).join("\n");
    assert.deepEqual(await sentencesOf(text), NG_ITEMS);
  });

  it("「-」「*」「+」「1.」の箇条書きと引用の中の箇条書きを指摘し、行番号を返す", async () => {
    const text = "- 曲ごとに選べます\n* 曲ごとに選べます\n+ 曲ごとに選べます\n1. 曲ごとに選べます\n> - 曲ごとに選べます\n";
    const findings = await findOmissions(text, "a.md");
    assert.deepEqual(findings.map((finding) => finding.line), [1, 2, 3, 4, 5]);
  });

  it("「ことができます」の「が」や「ではありません」の「は」は、主語に数えない", async () => {
    const text = "- 曲ごとに指定することができます\n- 曲ごとではありません\n- 曲ごとに指定するわけではありません\n";
    assert.equal((await sentencesOf(text)).length, 2);
  });

  it("折り返した続きの行にある主語も数える", () => assertNotFlagged("- 曲ごとに、\n  Like の条件を設定できます\n"));

  it("「が」の前に空白があっても主語に数える", () => assertNotFlagged("- `release.yml` がすでにあります\n"));

  it("話題を示す「について」「しか」「か」がある項目は指摘しない", () =>
    assertNotFlagged("- 解約の手順について説明します\n- 一部のアカウントしか入りません\n- 通信できるか確認します\n"));

  it("常体、依頼、名詞止め、過去の報告、定型のあいさつは指摘しない", () =>
    assertNotFlagged(
      "- 曲ごとに選べる\n- 保存する\n- 曲ごとに選んでください\n- 曲ごとの設定\n- 曲ごとに選べるようにしました\n- よろしくお願いします\n- 曲ごとに選びましょう\n- 曲ごとに選べますか？\n",
    ));

  it("「ラベル: 説明」と太字の見出し語がある項目は指摘しない", () =>
    assertNotFlagged("- 初期設定: オフにできます\n- **Like の条件** 曲ごとに選べます\n"));

  it("段落、見出し、コードブロック、frontmatter、タスクリスト、変更履歴は指摘しない", () =>
    assertNotFlagged(
      "---\ntags:\n- 曲ごとに選べます\n---\n## 曲ごとに選べます\n曲ごとに選べます。\n```\n- 曲ごとに選べます\n```\n- [ ] 曲ごとに選べます\n## 変更履歴\n- 曲ごとに選べます\n",
    ));

  it("CHANGELOG のファイルは指摘しない", () => assertNotFlagged("- 曲ごとに選べます\n", "CHANGELOG.md"));

  it("コードのファイルでは「・」の行だけを箇条書きとみなす", async () => {
    const text = " * 曲ごとに選べます\n- 曲ごとに選べます\n・曲ごとに選べます\n";
    assert.deepEqual((await findOmissions(text, "a.ts")).map((finding) => finding.line), [3]);
  });

  describe("手順や指示", () => {
    const step = "編集画面でチェックして保存します";

    it("番号付きの項目、手順の見出しの下、条件を含む項目の「〜します」は指摘しない", () =>
      assertNotFlagged(`1. ${step}\n## 使い方\n- ${step}\n## 概要\n- 保存したら次へ進みます\n`));

    it("作業を指示するファイルの「〜します」は指摘しない", () => assertNotFlagged(`- ${step}\n`, "skills/a/SKILL.md"));

    it("手順の中でも「できます」は指摘する", async () => {
      assert.equal((await sentencesOf("1. 曲ごとにオンにできます\n")).length, 1);
    });
  });
});

describe("ヒアドキュメントでの書き込みの取り出し", () => {
  const writesOf = (command) => findHeredocWrites(command, "/work");

  it("cat と tee の書き込み先、本文、追記かどうかを返す", () => {
    assert.deepEqual(writesOf("cat > a.md <<'EOF'\n本文\nEOF"), [{ filePath: "/work/a.md", append: false, body: "本文\n" }]);
    assert.deepEqual(writesOf('cat <<EOF >> "/tmp/b c.md"\n本文\nEOF'), [{ filePath: "/tmp/b c.md", append: true, body: "本文\n" }]);
    assert.deepEqual(writesOf("cat <<-EOF | tee -a c.md\n\t本文\n\tEOF"), [{ filePath: "/work/c.md", append: true, body: "本文\n" }]);
  });

  it("cd したあとの相対パスは、移った先を基準にする", () => {
    assert.equal(writesOf("cd sub && cat > a.md <<EOF\n本文\nEOF")[0].filePath, "/work/sub/a.md");
  });

  it("cwd が cd したあとの場所なら、cwd の直下のファイルを書き込み先にする", () => {
    const testDirectory = dirname(fileURLToPath(import.meta.url));
    const [write] = findHeredocWrites("cd test && cat > omission.test.mjs <<EOF\n本文\nEOF", testDirectory);
    assert.equal(write.filePath, join(testDirectory, "omission.test.mjs"));
  });

  it("コミットメッセージ、スクリプト、ファイルに書かないもの、変数のパスは対象にしない", () => {
    for (const command of [
      "git commit -m \"$(cat <<'EOF'\n本文\nEOF\n)\"",
      "git commit -F - <<EOF\n本文\nEOF",
      "python3 - > out.txt <<EOF\n本文\nEOF",
      "cat <<EOF\n本文\nEOF",
      "cat > \"$OUT\" <<EOF\n本文\nEOF",
      "cat > /dev/stderr <<EOF\n本文\nEOF",
    ]) {
      assert.deepEqual(writesOf(command), [], command);
    }
  });

  it("本文の中の「<<」は、次のヒアドキュメントとみなさない", () => {
    assert.equal(writesOf("cat > a.md <<A\ncat > b.md <<B\nA").length, 1);
  });
});
