// Python reports Unicode code-point offsets. JavaScript slices UTF-16 strings.
// Verify the source slice before letting it become a displayed citation.
export function excerptRange(passage, excerpt) {
  if (!excerpt || excerpt.passage_id !== passage.passage_id || !excerpt.text ||
      !Number.isInteger(excerpt.start) || !Number.isInteger(excerpt.end) ||
      excerpt.start < 0 || excerpt.start >= excerpt.end) return null;
  const points = Array.from(passage.text);
  if (excerpt.end > points.length) return null;
  if (points.slice(excerpt.start, excerpt.end).join('') !== excerpt.text) return null;
  const start = points.slice(0, excerpt.start).join('').length;
  return {start, end:start + excerpt.text.length};
}

export function firstSentence(text) {
  // Skip initials, titles and abbreviations without rewriting the source.
  let end = text.length;
  for (const mark of text.matchAll(/[.!?](?:["'”’]+)?(?=\s|$)/g)) {
    const prefix = text.slice(0, mark.index + 1);
    if (/(?:\b[A-Za-z]\.){2,}$|\b(?:Prof|Dr|Mr|Ms|Mrs|Fig|No)\.$/.test(prefix)) continue;
    end = mark.index + mark[0].length;
    break;
  }
  return text.slice(0,end);
}
