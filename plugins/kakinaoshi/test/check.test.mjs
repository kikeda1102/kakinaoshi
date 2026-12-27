import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const pluginRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const scriptPath = join(pluginRoot, "scripts", "check.mjs");

const makeWorkspace = () => {
  const dir = mkdtempSync(join(tmpdir(), "kakinaoshi-test-"));
  return {
    dir,
    configHome: join(dir, "config"),
    dataDir: join(dir, "data"),
  };
};

const runHook = (workspace, input, args = []) => {
  const result = spawnSync("node", [scriptPath, ...args], {
    input: JSON.stringify(input),
    encoding: "utf8",
    env: {
      ...process.env,
      CLAUDE_PLUGIN_ROOT: pluginRoot,
      CLAUDE_PLUGIN_DATA: workspace.dataDir,
      XDG_CONFIG_HOME: workspace.configHome,
    },
  });
  assert.equal(result.status, 0, result.stderr);
  return result.stdout === "" ? null : JSON.parse(result.stdout);
};

const writeFile = (workspace, name, content) => {
  const path = join(workspace.dir, name);
  writeFileSync(path, content);
  return path;
};

const writeInput = (filePath, content) => ({ tool_name: "Write", tool_input: { file_path: filePath, content } });

describe("Write", () => {
  it("新しいファイルでは全体を点検する", () => {
    const workspace = makeWorkspace();
    const content = "この設定が効く。\n正本はここに置く。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "new.md", content), content));
    assert.equal(output.decision, "block");
    assert.match(output.reason, /new\.md:1「この設定が効く。」/);
    assert.match(output.reason, /new\.md:2「正本はここに置く。」/);
  });

  it("普通の用法と似た語は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "ドアを静かに閉める。\n効率がよい。\n有効にする。\n内容を確認してから保存します。\n";
    assert.equal(runHook(workspace, writeInput(writeFile(workspace, "ok.md", content), content)), null);
  });

  it("比喩の「静かに」と文末の「だけ。」を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "設定が静かに壊れる。\n警告は静かに無視される。\n確認するだけ。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "metaphor.md", content), content));
    assert.equal(output.reason.match(/^- /gm).length, 3);
  });

  it("コミット済みのファイルでは、もとからある指摘を除く", () => {
    const workspace = makeWorkspace();
    const git = (...args) => execFileSync("git", ["-C", workspace.dir, ...args], { stdio: "ignore" });
    const path = writeFile(workspace, "tracked.md", "もとの設定が効く。\n");
    git("init", "-q");
    git("-c", "user.name=test", "-c", "user.email=test@example.com", "add", ".");
    git("-c", "user.name=test", "-c", "user.email=test@example.com", "commit", "-q", "-m", "init");
    const content = "もとの設定が効く。\n新しい正本を置く。\n";
    writeFileSync(path, content);
    const output = runHook(workspace, writeInput(path, content));
    assert.doesNotMatch(output.reason, /もとの設定/);
    assert.match(output.reason, /tracked\.md:2「新しい正本を置く。」/);
  });

  it("書き換え前の中身が結果にあれば、それと比べる", () => {
    const workspace = makeWorkspace();
    const content = "前回の設定が効く。\n新しい正本を置く。\n";
    const output = runHook(workspace, {
      ...writeInput(writeFile(workspace, "overwrite.md", content), content),
      tool_response: { type: "update", originalFile: "前回の設定が効く。\n" },
    });
    assert.equal(output.reason.match(/^- /gm).length, 1);
    assert.match(output.reason, /overwrite\.md:2「新しい正本を置く。」/);
  });

  it("日本語がなければ何も出さない", () => {
    const workspace = makeWorkspace();
    const content = "const x = 1;\n";
    assert.equal(runHook(workspace, writeInput(writeFile(workspace, "a.ts", content), content)), null);
  });

  it("コードのコメントも点検する", () => {
    const workspace = makeWorkspace();
    const content = "// この設定が効く\nconst x = 1;\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "a.ts", content), content));
    assert.match(output.reason, /a\.ts:1/);
  });
});

describe("Edit と MultiEdit", () => {
  it("old_string にあった指摘は除き、ファイルでの行番号を示す", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "edit.md", "一行目。\n設定が効く。正本も置く。\n");
    const output = runHook(workspace, {
      tool_name: "Edit",
      tool_input: { file_path: path, old_string: "設定が効く。", new_string: "設定が効く。正本も置く。" },
    });
    assert.equal(output.reason.match(/^- /gm).length, 1);
    assert.match(output.reason, /edit\.md:2/);
    assert.match(output.reason, /「正本」/);
  });

  it("指摘が増えなければ何も出さない", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "same.md", "設定が効く。と書いた。\n");
    const output = runHook(workspace, {
      tool_name: "Edit",
      tool_input: { file_path: path, old_string: "設定が効く。", new_string: "設定が効く。と書いた。" },
    });
    assert.equal(output, null);
  });

  it("MultiEdit はそれぞれの置き換えを点検する", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "multi.md", "A は効く。\nB は正本。\n");
    const output = runHook(workspace, {
      tool_name: "MultiEdit",
      tool_input: {
        file_path: path,
        edits: [
          { old_string: "A", new_string: "A は効く。" },
          { old_string: "B", new_string: "B は正本。" },
        ],
      },
    });
    assert.equal(output.reason.match(/^- /gm).length, 2);
  });
});

describe("NotebookEdit", () => {
  it("new_source を点検する", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "a.ipynb", "{}");
    const output = runHook(workspace, {
      tool_name: "NotebookEdit",
      tool_input: { notebook_path: path, new_source: "# 設定が効く" },
    });
    assert.match(output.reason, /a\.ipynb「/);
  });

  it("セルの削除では何も出さない", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "b.ipynb", "{}");
    const output = runHook(workspace, {
      tool_name: "NotebookEdit",
      tool_input: { notebook_path: path, cell_id: "x", edit_mode: "delete" },
    });
    assert.equal(output, null);
  });
});

describe("くだけた「〜が出る」「〜が切れる」", () => {
  // 汎用の「出る」の項目が同じ行を拾うため、出力の有無ではなく項目ごとの文言で確かめる
  const casualMessages = [/「画面が出る」はくだけた言い方です。/, /「警告が出る」はくだけた言い方です。/, /「連携が切れる」はくだけた言い方です。/];

  it("「画面が出る」「警告が出る」「連携が切れる」を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "許可の前に警告の画面が出ます。\n警告が出ます。\nGoogle との連携が切れたため\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "casual.md", content), content));
    for (const message of casualMessages) {
      assert.match(output.reason, message);
    }
  });

  it("「表示される」や別の意味の「出る」「切れる」は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "警告の画面が表示されます。\n家を出ます。\n電池が切れました。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "plain.md", content), content));
    for (const message of casualMessages) {
      assert.doesNotMatch(output?.reason ?? "", message);
    }
  });
});

describe("くだけた「スペースを打つ」", () => {
  const casualMessage = /「スペースを打つ」はくだけた言い方です。/g;

  it("「打ちます」「打って」「打つと」の活用形を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "スペースを打ちます。\nスペースを打ってから確定します。\nスペースを打つと区切れます。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "space.md", content), content));
    assert.equal(output.reason.match(casualMessage).length, 3);
  });

  it("「入力する」やスペース以外を打つ文は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "スペースを入力します。\n釘を打ちます。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "space-plain.md", content), content));
    assert.doesNotMatch(output?.reason ?? "", casualMessage);
  });
});

describe("曖昧な「移る」", () => {
  const vagueMessage = /「移る」は何が起きるのかが曖昧です。/g;

  it("「移る」「移ります」「移って」の活用形と、「まで」の付かない使い方を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "押すとそこまで移る。\n別のチームに移ります。\n一覧まで移ってから開きます。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "move.md", content), content));
    assert.equal(output.reason.match(vagueMessage).length, 3);
  });

  it("「遷移する」「移動する」「移籍する」は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "押すとそこまで遷移します。\n別のチームに移動します。\n別のチームに移籍します。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "move-plain.md", content), content));
    assert.doesNotMatch(output?.reason ?? "", vagueMessage);
  });
});

describe("不自然な「〜まで入っている」", () => {
  const vagueMessage = /「〜まで入っている」は、作業がどこまで済んだかを表すには不自然です。/g;

  it("「入っています」「入った」「入る」の活用形を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "画面と仕組みまで入っています。\n送信まで入った。\n下書きまで入る。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "done.md", content), content));
    assert.equal(output.reason.match(vagueMessage).length, 3);
  });

  it("「導入済み」や「まで」の付かない「入る」は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "画面と仕組みまで導入済みです。\n部屋に入ります。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "done-plain.md", content), content));
    assert.doesNotMatch(output?.reason ?? "", vagueMessage);
  });
});

describe("あいまいな「動き」", () => {
  const vagueMessage = /ソフトウェアの振る舞いを「動き」と呼ぶのは、何を指すのかがあいまいです。/g;

  it("「動き」を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "気になる動きがあれば教えてください。\n画面の動きを確かめます。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "motion.md", content), content));
    assert.equal(output.reason.match(vagueMessage).length, 2);
  });

  it("「動く」や「動作」は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "見本のサイトで動かしました。\n送信の動作を確かめます。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "motion-plain.md", content), content));
    assert.doesNotMatch(output?.reason ?? "", vagueMessage);
  });
});

describe("何が起きるのかがわからない「ワークスペースを閉じる」", () => {
  const vagueMessage = /ブランチを消すことを「閉じる」と書くと、何が起きるのかがわかりません。/g;

  it("ワークスペース、ワークツリー、作業用のフォルダ、ブランチを「閉じる」文を指摘する", () => {
    const workspace = makeWorkspace();
    const lines = [
      "作業が終わったらワークスペースを閉じます。",
      "ワークスペースも閉じておきます。",
      "ワークツリーを閉じました。",
      "作業ツリーは閉じてください。",
      "作業フォルダーを閉じた。",
      "作業用フォルダを閉じます。",
      "作業用のフォルダを閉じてから報告します。",
      "ブランチが閉じられた。",
    ];
    const content = `${lines.join("\n")}\n`;
    const output = runHook(workspace, writeInput(writeFile(workspace, "workspace.md", content), content));
    assert.equal(output.reason.match(vagueMessage).length, lines.length);
  });

  it("普通の「閉じる」や「削除する」は指摘しない", () => {
    const workspace = makeWorkspace();
    const content =
      "ダイアログを閉じる。\nウィンドウを閉じます。\nIssue を閉じました。\nファイルツリーを閉じる。\nフォルダを閉じる。\nワークスペースを削除する。\n作業用のフォルダとブランチを削除する。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "workspace-plain.md", content), content));
    assert.doesNotMatch(output?.reason ?? "", vagueMessage);
  });
});

describe("個人の辞書", () => {
  const writePersonalDictionary = (workspace, content, name = "kakinaoshi") => {
    const dir = join(workspace.configHome, name);
    mkdirSync(dir, { recursive: true });
    const path = join(dir, "dictionary.json");
    writeFileSync(path, content);
    return path;
  };

  it("デフォルトの辞書と合わせて点検する", () => {
    const workspace = makeWorkspace();
    writePersonalDictionary(
      workspace,
      JSON.stringify({ entries: [{ message: "「醸成」は避けます。", tokens: [{ pos: "名詞", basic_form: "醸成" }] }] }),
    );
    const content = "文化を醸成する。\n設定が効く。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "p.md", content), content));
    assert.match(output.reason, /「醸成」は避けます。/);
    assert.match(output.reason, /「効く」/);
  });

  it("壊れていればデフォルトの辞書だけで点検し、利用者に知らせる", () => {
    const workspace = makeWorkspace();
    writePersonalDictionary(workspace, "{ broken");
    const content = "設定が効く。\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "q.md", content), content));
    assert.match(output.reason, /「効く」/);
    assert.match(output.systemMessage, /デフォルトの辞書だけで点検しました/);
  });

  it("個人の辞書そのものへの書き込みは点検しない", () => {
    const workspace = makeWorkspace();
    const content = JSON.stringify({ entries: [{ message: "「効く」は避けます。", tokens: [{ basic_form: "効く" }] }] });
    const path = writePersonalDictionary(workspace, content);
    assert.equal(runHook(workspace, writeInput(path, content)), null);
  });

  const dictionaryOf = (word) =>
    JSON.stringify({ entries: [{ message: `「${word}」は避けます。`, tokens: [{ pos: "名詞", basic_form: word }] }] });

  const checkText = (workspace, content) =>
    runHook(workspace, writeInput(writeFile(workspace, "m.md", content), content));

  const currentPathOf = (workspace) => join(workspace.configHome, "kakinaoshi", "dictionary.json");

  it("改名前の場所の辞書をコピーして使い、古いファイルは残す", () => {
    const workspace = makeWorkspace();
    const formerPath = writePersonalDictionary(workspace, dictionaryOf("醸成"), "tenaoshi");
    const output = checkText(workspace, "文化を醸成する。\n");
    assert.match(output.reason, /「醸成」は避けます。/);
    assert.equal(readFileSync(currentPathOf(workspace), "utf8"), dictionaryOf("醸成"));
    assert.equal(readFileSync(formerPath, "utf8"), dictionaryOf("醸成"));
  });

  it("いまの場所に辞書があれば、改名前の辞書で上書きしない", () => {
    const workspace = makeWorkspace();
    writePersonalDictionary(workspace, dictionaryOf("醸成"), "tenaoshi");
    writePersonalDictionary(workspace, dictionaryOf("文化"));
    const output = checkText(workspace, "文化を醸成する。\n");
    assert.match(output.reason, /「文化」は避けます。/);
    assert.doesNotMatch(output.reason, /「醸成」は避けます。/);
    assert.equal(readFileSync(currentPathOf(workspace), "utf8"), dictionaryOf("文化"));
  });

  it("辞書のパスを調べるコマンドは、先に改名前の辞書を引き継ぐ", () => {
    const workspace = makeWorkspace();
    writePersonalDictionary(workspace, dictionaryOf("醸成"), "tenaoshi");
    const stdout = execFileSync("node", [join(pluginRoot, "scripts", "dictionary-path.mjs")], {
      encoding: "utf8",
      env: { ...process.env, XDG_CONFIG_HOME: workspace.configHome },
    });
    assert.equal(stdout.trim(), currentPathOf(workspace));
    assert.equal(readFileSync(currentPathOf(workspace), "utf8"), dictionaryOf("醸成"));
  });

  it("どちらの場所にも辞書がなければ、ファイルを作らない", () => {
    const workspace = makeWorkspace();
    checkText(workspace, "内容を確認します。\n");
    assert.equal(existsSync(currentPathOf(workspace)), false);
  });
});

describe("対象外と異常な入力", () => {
  it("プラグイン自身のフォルダは点検しない", () => {
    const workspace = makeWorkspace();
    const content = "設定が効く。\n";
    assert.equal(runHook(workspace, writeInput(join(pluginRoot, "dictionary.json"), content)), null);
  });

  it("形の違う入力では何も出力せずに終わる", () => {
    const workspace = makeWorkspace();
    assert.equal(runHook(workspace, { tool_name: "Write", tool_input: "壊れた入力" }), null);
  });

  it("依存パッケージがなければ何も出力せずに終わる", () => {
    const workspace = makeWorkspace();
    const copiedRoot = join(workspace.dir, "plugin");
    const copiedScripts = join(copiedRoot, "scripts");
    mkdirSync(copiedRoot);
    execFileSync("cp", ["-R", join(pluginRoot, "scripts"), copiedRoot]);
    const content = "設定が効く。\n";
    const result = spawnSync("node", [join(copiedScripts, "check.mjs")], {
      input: JSON.stringify(writeInput(writeFile(workspace, "r.md", content), content)),
      encoding: "utf8",
      env: { ...process.env, CLAUDE_PLUGIN_ROOT: join(workspace.dir, "plugin") },
    });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });
});

describe("依頼の「〜してください」に付けた「？」", () => {
  const requestMessage = /「〜してください」は依頼の文なので、後ろに「？」を付けると不自然です。/g;

  it("全角と半角の「？」を指摘する", () => {
    const workspace = makeWorkspace();
    const content = "どちらかのボタンを押してください？\n書き終えたら教えてください?\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "request.md", content), content));
    assert.equal(output.reason.match(requestMessage).length, 2);
  });

  it("句点で終える依頼や問いの文は指摘しない", () => {
    const workspace = makeWorkspace();
    const content = "どちらかのボタンを押してください。\nどちらにしますか？\n";
    const output = runHook(workspace, writeInput(writeFile(workspace, "request-plain.md", content), content));
    assert.doesNotMatch(output?.reason ?? "", requestMessage);
  });
});

describe("箇条書きの省略の点検", () => {
  const omission = /「何が」「何は」「何を」がありません/g;
  const bashInput = (workspace, command) => ({ tool_name: "Bash", cwd: workspace.dir, tool_input: { command } });

  it("Edit で行の途中を書き換えても、行全体を点検して行番号を示す", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "edit.md", "# 案\n\n- 曲ごとにオンにできます\n");
    const added = runHook(workspace, {
      tool_name: "Edit",
      tool_input: { file_path: path, old_string: "条件は、曲ごとに", new_string: "曲ごとに" },
    });
    assert.match(added.reason, /edit\.md:3「曲ごとにオンにできます」/);
  });

  it("項目の 2 文目だけを編集したときは、もとからある 1 文目を指摘しない", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "second.md", "- 曲ごとに選べます。説明 B です。\n");
    const output = runHook(workspace, {
      tool_name: "Edit",
      tool_input: { file_path: path, old_string: "説明 A", new_string: "説明 B" },
    });
    assert.equal(output, null);
  });

  it("Edit の結果に編集前の中身があれば、それと比べる", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "original.md", "- 曲ごとに選べます\n- 曲ごとに選べます\n");
    const output = runHook(workspace, {
      tool_name: "Edit",
      tool_input: { file_path: path, old_string: "条件を選べます", new_string: "曲ごとに選べます" },
      tool_response: { originalFile: "- 曲ごとに選べます\n- 曲の条件を選べます\n" },
    });
    assert.equal(output.reason.match(omission).length, 1);
  });

  it("Edit で手順の見出しの下を書き換えたときは、手順とみなす", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "steps.md", "## 使い方\n\n- 編集画面でチェックして保存します\n");
    const output = runHook(workspace, {
      tool_name: "Edit",
      tool_input: { file_path: path, old_string: "開きます", new_string: "保存します" },
    });
    assert.equal(output, null);
  });

  it("Bash のヒアドキュメントで書いた文章を、辞書と箇条書きの両方で点検する", () => {
    const workspace = makeWorkspace();
    writeFile(workspace, "post.md", "・曲ごとに選べます\n設定が効く。\n");
    const output = runHook(workspace, bashInput(workspace, "cat > post.md <<'EOF'\n・曲ごとに選べます\n設定が効く。\nEOF"));
    assert.match(output.reason, /post\.md:1「・?曲ごとに選べます」/);
    assert.match(output.reason, /post\.md:2「設定が効く。」/);
  });

  it("追記では、もとからある行を指摘しない", () => {
    const workspace = makeWorkspace();
    writeFile(workspace, "append.md", "- 曲ごとに選べます\n- 曲ごとにオンにできます\n");
    const output = runHook(workspace, bashInput(workspace, "cat >> append.md <<EOF\n- 曲ごとにオンにできます\nEOF"));
    assert.equal(output.reason.match(omission).length, 1);
    assert.match(output.reason, /append\.md:2/);
  });

  it("コミットメッセージのヒアドキュメントや、ほかのコマンドでは何も出さない", () => {
    const workspace = makeWorkspace();
    const commit = "git commit -m \"$(cat <<'EOF'\n- 曲ごとに選べます\nEOF\n)\"";
    assert.equal(runHook(workspace, bashInput(workspace, commit)), null);
    assert.equal(runHook(workspace, bashInput(workspace, "echo 設定が効く")), null);
  });
});

describe("文章を渡して点検するコマンド", () => {
  const lintText = (workspace, args, input) =>
    spawnSync("node", [join(pluginRoot, "scripts", "lint-text.mjs"), ...args], {
      input,
      encoding: "utf8",
      env: { ...process.env, XDG_CONFIG_HOME: workspace.configHome, CLAUDE_PLUGIN_DATA: workspace.dataDir },
    });

  it("標準入力を点検し、指摘があれば終了コード 1 にする", () => {
    const result = lintText(makeWorkspace(), [], "・曲ごとに選べます\n設定が効く。\n");
    assert.equal(result.status, 1);
    assert.match(result.stdout, /draft\.md:1「曲ごとに選べます」/);
    assert.match(result.stdout, /draft\.md:2「設定が効く。」/);
  });

  it("指摘がなければ何も出力せず、終了コード 0 にする", () => {
    const result = lintText(makeWorkspace(), [], "・曲の条件は、曲ごとに選べます\n");
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  it("--each-line では、行頭の記号がない行も点検する", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "subtitles.txt", "曲ごとに選べます\n");
    assert.equal(lintText(workspace, [path]).status, 0);
    const result = lintText(workspace, ["--each-line", path]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /subtitles\.txt:1/);
  });

  it("--each-line では、字幕のファイルの行も点検する", () => {
    const workspace = makeWorkspace();
    const path = writeFile(workspace, "movie.srt", "1\n00:00:01,000 --> 00:00:02,000\n曲ごとに選べます\n");
    const result = lintText(workspace, ["--each-line", path]);
    assert.equal(result.status, 1);
    assert.match(result.stdout, /movie\.srt:3/);
  });

  it("ファイルがなければ終了コード 2 にする", () => {
    assert.equal(lintText(makeWorkspace(), ["/no/such/file.md"]).status, 2);
  });
});

describe("Codex の書き込み後の点検", () => {
  const patch = (workspace, body) => runHook(workspace, {
    hook_event_name: "PostToolUse",
    cwd: workspace.dir,
    tool_name: "apply_patch",
    tool_input: { command: `*** Begin Patch\n${body}\n*** End Patch` },
    tool_response: "Success",
  }, ["--codex"]);

  it("複数ファイルの追加と移動を含む更新で、新しい指摘だけをモデルに渡す", () => {
    const workspace = makeWorkspace();
    writeFile(workspace, "new.md", "この設定が効く。\n");
    writeFile(workspace, "moved.md", "正本です。\n説明\n警告が出る。\n");
    const output = patch(workspace, `*** Add File: new.md
+この設定が効く。
*** Delete File: gone.md
*** Update File: old.md
*** Move to: moved.md
@@
-正本です。
+正本です。
 説明
@@
-確認します。
+警告が出る。`);
    assert.equal(output.decision, undefined);
    assert.equal(output.hookSpecificOutput.hookEventName, "PostToolUse");
    const report = output.hookSpecificOutput.additionalContext;
    assert.match(report, /new\.md:1「この設定が効く。」/);
    assert.match(report, /moved\.md:3「警告が出る。」/);
    assert.doesNotMatch(report, /正本/);
  });

  it("削除行や周辺の行にだけ対象語がある場合は何も返さない", () => {
    const workspace = makeWorkspace();
    assert.equal(patch(workspace, `*** Update File: doc.md
@@
 正本です。
-この設定が効く。
+設定を保存します。`), null);
    assert.equal(patch(workspace, "*** Delete File: old.md"), null);
  });

  it("シェルのヒアドキュメントでも指摘を追加の文脈として返す", () => {
    const workspace = makeWorkspace();
    const output = runHook(workspace, {
      cwd: workspace.dir,
      tool_name: "Bash",
      tool_input: { command: "cat > draft.md <<'END'\nこの設定が効く。\nEND" },
    }, ["--codex"]);
    assert.match(output.hookSpecificOutput.additionalContext, /この設定が効く/);
  });
});
