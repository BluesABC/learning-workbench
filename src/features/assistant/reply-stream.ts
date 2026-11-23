import { agentDecision } from './routing';

// Only reveal text after all routing fields are valid and require no tool execution.
// Tool claims remain buffered until the real operation has completed.
export function partialReply(content: string): string | null {
  const match = /"reply_message"\s*:\s*"/.exec(content);
  if (!match) return null;
  try {
    const prefix = JSON.parse(content.slice(0, match.index) + '"reply_message":""}');
    const decision = agentDecision.parse(prefix);
    if (decision.tool_to_call !== null) return null;
  } catch {
    return null;
  }
  const start = match.index + match[0].length;
  let end = start;
  while (end < content.length) {
    if (content[end] === '"') break;
    if (content[end] === '\\') end++;
    end++;
  }
  const raw = content.slice(start, Math.min(end, content.length));
  // A network chunk can end halfway through a JSON escape or a surrogate pair.
  for (let trim = 0; trim <= Math.min(6, raw.length); trim++) {
    try {
      let text: string = JSON.parse('"' + raw.slice(0, raw.length - trim) + '"');
      if (/[\uD800-\uDBFF]$/.test(text)) text = text.slice(0, -1);
      return text;
    } catch {
      /* Wait for the next chunk to complete the escape. */
    }
  }
  return null;
}
