// 箇条書きの文のうち、「何が」「何は」「何を」を示す語がないまま述語で終わるものを見つける。
// 語が「ない」ことは辞書の tokens では表せないため、形態素解析の結果を直接調べる。
import { tokenize } from "kuromojin";
import { containsJapanese } from "./input.mjs";

export const OMISSION_MESSAGE =
  "箇条書きの文に、「何が」「何は」「何を」がありません。1 行だけを読んでも何の話かがわかるように書いてください。" +
  "例: 「曲ごとに選べます」→「Like の条件は、アーティストが曲ごとに設定できます」。手順の指示のように省略が自然な場合は、そのままで構いません。";

const MARKDOWN_PATH = /\.(md|markdown|mdx)$/i;
const PROSE_PATH = /(\.(md|markdown|mdx|txt)|(^|\/)[^./]+)$/i;
const HISTORY_PATH = /(^|\/)(changelog|changes|history|release[-_ ]?notes?)[^/]*$/i;
const HISTORY_HEADING = /変更履歴|更新履歴|リリースノート|change ?log|release notes?/i;
const PROCEDURE_HEADING = /手順|使い方|やり方|方法|流れ|準備|セットアップ|インストール|操作|設定する|確認する/;
// Claude や開発者に作業を指示するファイルでは、「〜します」は指示であり、主語を省くのが自然である。
const INSTRUCTION_PATH = /(^|\/)((CLAUDE|AGENTS|SKILL)\.md$|(rules|skills|commands|agents)\/)/;

// コードのコメントや YAML の「-」「*」は箇条書きではないことが多いため、コードでは「・」だけを箇条書きとみなす。
const PROSE_BULLET = /^\s*(?:[-*+]\s+|[•・]\s*|\d{1,3}[.．)）](?!\d)\s*|[①-⑳]\s*)/;
const CODE_BULLET = /^\s*・\s*/;
const NUMBERED_MARKER = /^\s*(\d|[①-⑳])/;
const TASK_BOX = /^\[[ xX]\]/;
const QUOTE_MARK = /^\s*(?:>\s?)+/;
const HEADING = /^\s*(#{1,6})\s+(.*)$/;
const FENCE = /^\s*(`{3,}|~{3,})/;

/**
 * 箇条書きの項目を、始まる行の番号、本文、手順の一部かどうかの組で取り出す。折り返した続きの行は同じ項目につなげる。
 * コードブロック、frontmatter、変更履歴の節は読み飛ばす。
 */
export const extractListItems = (text, filePath) => {
  const isProse = PROSE_PATH.test(filePath);
  const bullet = isProse ? PROSE_BULLET : CODE_BULLET;
  const lines = text.split("\n");
  const items = [];
  let fence = null;
  let historyLevel = null;
  let procedureLevel = null;
  let current = null;
  let inFrontmatter = MARKDOWN_PATH.test(filePath) && lines[0] === "---";

  lines.forEach((rawLine, index) => {
    const line = rawLine.replace(QUOTE_MARK, "");
    if (inFrontmatter) {
      inFrontmatter = index === 0 || line !== "---";
      return;
    }
    const fenceMatch = isProse ? FENCE.exec(line) : null;
    if (fence !== null) {
      if (fenceMatch !== null && fenceMatch[1].startsWith(fence)) {
        fence = null;
      }
      return;
    }
    if (fenceMatch !== null) {
      fence = fenceMatch[1];
      current = null;
      return;
    }
    const heading = isProse ? HEADING.exec(line) : null;
    if (heading !== null) {
      const level = heading[1].length;
      if (historyLevel !== null && level <= historyLevel) {
        historyLevel = null;
      }
      if (historyLevel === null && HISTORY_HEADING.test(heading[2])) {
        historyLevel = level;
      }
      if (procedureLevel !== null && level <= procedureLevel) {
        procedureLevel = null;
      }
      if (procedureLevel === null && PROCEDURE_HEADING.test(heading[2])) {
        procedureLevel = level;
      }
      current = null;
      return;
    }
    const marker = bullet.exec(line);
    if (marker !== null) {
      const body = line.slice(marker[0].length).trim();
      const isStep = procedureLevel !== null || NUMBERED_MARKER.test(marker[0]);
      current = historyLevel !== null || TASK_BOX.test(body) ? null : { line: index + 1, text: body, isStep };
      if (current !== null) {
        items.push(current);
      }
      return;
    }
    if (current !== null && /^\s+\S/.test(line)) {
      current.text += line.trim();
      return;
    }
    current = null;
  });
  return items;
};

const PARENTHESES = /[（(][^（()）]*[)）]/g;
// 引用した言葉の中の「は」「を」は、項目の主語や目的語ではないため、ひとつの名詞に置き換える。
const QUOTATION = /「[^「」]*」|『[^『』]*』|`[^`]*`/g;
const PLACEHOLDER = "名前";

const removeRepeatedly = (text, pattern, replacement) => {
  const next = text.replace(pattern, replacement);
  return next === text ? text : removeRepeatedly(next, pattern, replacement);
};

const plainText = (text) =>
  removeRepeatedly(
    removeRepeatedly(
      text
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
        .replace(/https?:\/\/[\w!#$%&'*+,./:;=?@~-]+/g, PLACEHOLDER),
      QUOTATION,
      PLACEHOLDER,
    ),
    PARENTHESES,
    "",
  )
    // 助詞の前に空白があると接続詞と解析されるため、詰める。
    .replace(/\s+(?=[はがをも])/g, "")
    .trim();

// 太字の見出し語や「ラベル: 説明」の形は、前に置いた語が何の話かを示している。
const HAS_LABEL = /^\*\*[^*]+\*\*|^[^。]*?(?:[:：]|——|―|→)/;

const FIRST_SENTENCE = /^[^。！？!?]*[。！？!?]?/;
const FIXED_PHRASE = /(ありがとう|お願い|よろしく|申し訳|ございま|おりま|かもしれ|かも知れ)/;

const isParticle = (token, surface, detail) =>
  token.pos === "助詞" && token.surface_form === surface && token.pos_detail_1 === detail;

/**
 * 丁寧語の現在形（「〜します」「〜できません」）で終わる文なら、述語の動詞の位置を返す。そうでなければ null を返す。
 */
const politeVerbIndex = (tokens) => {
  let end = tokens.length;
  while (end > 0 && (tokens[end - 1].pos === "記号" || tokens[end - 1].pos_detail_1 === "終助詞")) {
    if (/^(か|[？?])$/.test(tokens[end - 1].surface_form)) {
      return null;
    }
    end -= 1;
  }
  if (tokens[end - 1]?.surface_form === "ん") {
    end -= 1;
  }
  const polite = tokens[end - 1];
  const isPresent = polite?.pos === "助動詞" && polite.basic_form === "ます" && polite.surface_form !== "ましょ";
  return isPresent && tokens[end - 2]?.pos === "動詞" ? end - 2 : null;
};

// 「選べる」のような可能動詞は、「調べる」のような動詞と品詞では区別できないため、機能の説明で使う語を並べる。
const POTENTIAL_VERBS = [
  "できる", "選べる", "使える", "送れる", "作れる", "開ける", "読める", "書ける", "聴ける", "聞ける",
  "置ける", "消せる", "戻せる", "直せる", "残せる", "試せる", "頼める", "配れる", "買える", "払える",
];

/** 「できます」「選べます」「されます」のように、機能でできることや起こることを説明する述語かを調べる。 */
const describesBehavior = (verb) =>
  POTENTIAL_VERBS.includes(verb.basic_form) ||
  (verb.pos_detail_1 === "接尾" && ["れる", "られる"].includes(verb.basic_form));

const CONDITION_PARTICLES = ["と", "ば"];

/** 「〜したら」「〜すると」「〜してから」のように、手順の条件を含む文かを調べる。 */
const hasCondition = (tokens) =>
  tokens.some(
    (token, index) =>
      (token.pos === "助動詞" && token.surface_form === "たら") ||
      (token.pos_detail_1 === "接続助詞" && CONDITION_PARTICLES.includes(token.surface_form)) ||
      (token.surface_form === "から" && tokens[index - 1]?.surface_form === "て"),
  );

// 「〜について説明します」は話題を、「〜しか表示されません」は主語や目的語を示している。
const TOPIC_WORDS = ["について", "しか"];

/** 何の話かを示す「は」「が」「を」「も」などがあるかを調べる。 */
const hasTopic = (tokens) =>
  tokens.some((token, index) => {
    const previous = tokens[index - 1];
    if (isParticle(token, "は", "係助詞")) {
      // 「ではありません」「してはいけません」の「は」は、主題を示さない。
      return !(previous?.pos === "助動詞" && previous.surface_form === "で") && previous?.surface_form !== "て";
    }
    if (isParticle(token, "が", "格助詞")) {
      // 「〜ことができます」の「が」は、可能を表す言い回しの一部である。
      return !(previous?.surface_form === "こと" && tokens[index + 1]?.basic_form === "できる");
    }
    // 「通信できるか確認します」のような「か」は、確認する内容を前に置いている。
    return (
      isParticle(token, "を", "格助詞") ||
      isParticle(token, "も", "係助詞") ||
      (token.pos === "助詞" && (TOPIC_WORDS.includes(token.surface_form) || token.surface_form === "か"))
    );
  });

const omitsTopic = async (item, isInstructionFile) => {
  if (HAS_LABEL.test(item.text)) {
    return false;
  }
  const sentence = FIRST_SENTENCE.exec(plainText(item.text))[0];
  if (!containsJapanese(sentence) || FIXED_PHRASE.test(sentence)) {
    return false;
  }
  const tokens = await tokenize(sentence);
  const verbIndex = politeVerbIndex(tokens);
  if (verbIndex === null || hasTopic(tokens)) {
    return false;
  }
  const maybeInstruction = item.isStep || isInstructionFile || hasCondition(tokens);
  return !maybeInstruction || describesBehavior(tokens[verbIndex]);
};

/** 文章を点検し、指摘を辞書の点検と同じ形で返す。 */
export const findOmissions = async (text, filePath) => {
  if (HISTORY_PATH.test(filePath)) {
    return [];
  }
  const isInstructionFile = INSTRUCTION_PATH.test(filePath);
  const findings = [];
  for (const item of extractListItems(text, filePath)) {
    if (await omitsTopic(item, isInstructionFile)) {
      // 書き換えの前後はこの文で照合するため、項目の 2 文目以降を編集しても、もとからある指摘とみなせる。
      findings.push({ message: OMISSION_MESSAGE, line: item.line, sentence: FIRST_SENTENCE.exec(item.text)[0] });
    }
  }
  return findings;
};
