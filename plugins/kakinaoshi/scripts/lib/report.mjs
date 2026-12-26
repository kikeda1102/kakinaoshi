const MAX_SENTENCE_LENGTH = 80;

const truncate = (text) =>
  text.length > MAX_SENTENCE_LENGTH ? `${text.slice(0, MAX_SENTENCE_LENGTH)}…` : text;

const formatFinding = (finding) => {
  const location = finding.fileLine === null ? finding.filePath : `${finding.filePath}:${finding.fileLine}`;
  return `- ${location}「${truncate(finding.sentence)}」\n  ${finding.message}`;
};

export const formatFindings = (findings) => findings.map(formatFinding);

/** Claude に渡す指摘の文面を作る。 */
export const formatReport = (findings) =>
  [
    "kakinaoshi: AI が書く日本語に多い表現を見つけました。",
    "",
    ...formatFindings(findings),
    "",
    "今回書き込んだ部分だけを直してください。もとからある文章は変えないでください。",
    "普通の意味で使っている場合（「静かに閉める」「薬が効く」など）は、直さなくて構いません。",
  ].join("\n");
