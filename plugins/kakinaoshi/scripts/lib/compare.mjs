const keyOf = (finding) => `${finding.message}\u0000${finding.sentence}`;

/**
 * 書き換え後の指摘から、書き換え前にもあった指摘を除く。
 * 行番号は書き換えでずれ、同じ行に書き足すこともあるため、同じ指摘が同じ内容の文にあれば、もとからあったものとみなす。
 */
export const subtractFindings = (afterFindings, beforeFindings) => {
  const remaining = new Map();
  for (const finding of beforeFindings) {
    const key = keyOf(finding);
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  }
  return afterFindings.filter((finding) => {
    const key = keyOf(finding);
    const count = remaining.get(key) ?? 0;
    if (count > 0) {
      remaining.set(key, count - 1);
      return false;
    }
    return true;
  });
};
