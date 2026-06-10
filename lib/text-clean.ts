/**
 * Strip em and en dashes from LLM output.
 * Em dashes are one of the strongest AI giveaway tells.
 * Replaces with commas, then cleans up artifacts.
 *
 * Uses Unicode escapes so this file itself contains zero em dashes.
 */
const EM_DASH = '—';
const EN_DASH = '–';
const DASH_CHARS = `${EM_DASH}${EN_DASH}`;
const DASH_PATTERN = new RegExp(`\\s*[${DASH_CHARS}]\\s*`, 'g');

export function removeEmDashes(text: string): string {
  if (!text) return text;
  return text
    .replace(DASH_PATTERN, ', ')
    .replace(/,\s*([.!?;:])/g, '$1')
    .replace(/,(\s*,)+/g, ',')
    .replace(/^[,\s]+/gm, (match) => (match.includes('\n') ? '\n' : ''))
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/,\s*\n/g, '\n');
}

/**
 * Standard text cleanup for any LLM response.
 * - Removes em/en dashes
 * - Normalizes curly quotes to ASCII (safer for JSON parsing)
 */
export function cleanLLMText(text: string): string {
  if (!text) return text;
  let s = removeEmDashes(text);
  s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");
  return s;
}
