import Anthropic from '@anthropic-ai/sdk';
import { cleanLLMText } from './text-clean';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export type TokenLogger = (section: string, usage: TokenUsage) => void;

interface ChatOpts {
  systemPrompt?: string;
  maxTokens?: number;
}

export class LLMClient {
  private client: Anthropic;
  private model: string;
  private logger?: TokenLogger;

  constructor(
    apiKey: string,
    baseUrl: string,
    model: string = 'glm-4-7-flash',
    logger?: TokenLogger
  ) {
    this.client = new Anthropic({
      apiKey,
      baseURL: baseUrl,
      timeout: 55 * 1000,
      maxRetries: 1,
    });
    this.model = model;
    this.logger = logger;
  }

  async chat(
    section: string,
    messages: { role: 'user' | 'assistant'; content: string }[],
    opts: ChatOpts = {}
  ): Promise<string> {
    try {
      const response = await this.client.messages.create({
        model: this.model,
        max_tokens: opts.maxTokens ?? 2000,
        system: opts.systemPrompt,
        messages,
      });

      if (this.logger && response.usage) {
        this.logger(section, {
          inputTokens: response.usage.input_tokens ?? 0,
          outputTokens: response.usage.output_tokens ?? 0,
        });
      }

      const textBlock = response.content.find((block) => block.type === 'text');
      const raw = textBlock && 'text' in textBlock ? textBlock.text : '';
      return cleanLLMText(raw);
    } catch (error) {
      const raw = error instanceof Error ? error.message : String(error);
      const status = (error as { status?: number })?.status;
      const isTimeoutOrGateway =
        status === 504 ||
        status === 502 ||
        status === 408 ||
        /timeout|aborted|gateway|ECONNRESET/i.test(raw);
      const isHtmlBody = /<html|<!DOCTYPE/i.test(raw);
      const friendly = isTimeoutOrGateway || isHtmlBody
        ? `The model proxy timed out on the "${section}" call. Try again, or shorten your article. (status=${status ?? 'unknown'})`
        : raw;
      console.error(`LLM call failed [${section}]:`, friendly);
      throw new Error(friendly);
    }
  }

  async analyzeWithStructuredOutput<T>(
    section: string,
    prompt: string,
    schema?: string,
    maxTokens?: number
  ): Promise<T> {
    const systemPrompt = schema
      ? `You are a content analysis expert. Respond ONLY with valid JSON matching this schema: ${schema}. Start the response with { and end with }. No markdown code blocks, no preface, no commentary, no trailing text.`
      : 'You are a content analysis expert. Respond with valid JSON only. Start with { end with }. No markdown, no preface.';

    let lastError: unknown;
    let lastResponse = '';

    for (let attempt = 1; attempt <= 2; attempt++) {
      const response = await this.chat(
        section,
        [{ role: 'user', content: prompt }],
        { systemPrompt, maxTokens }
      );
      lastResponse = response;

      const cleaned = extractJsonBlock(response);
      try {
        return JSON.parse(cleaned) as T;
      } catch (err) {
        lastError = err;
        const repaired = repairJson(cleaned);
        if (repaired !== cleaned) {
          try {
            return JSON.parse(repaired) as T;
          } catch (err2) {
            lastError = err2;
          }
        }
        console.warn(
          `[${section}] JSON parse failed on attempt ${attempt}: ${(err as Error).message}. ` +
            `Response preview: ${cleaned.slice(0, 300)}...`
        );
      }
    }

    console.error(
      `[${section}] JSON parse failed after retry. Full response (first 2000 chars):\n${lastResponse.slice(0, 2000)}`
    );
    throw new Error(
      `LLM returned invalid JSON for section: ${section} (${(lastError as Error)?.message ?? 'unknown error'})`
    );
  }
}

function extractJsonBlock(text: string): string {
  let s = text.trim();

  s = s.replace(/^```(?:json|JSON)?\s*\n?/i, '');
  s = s.replace(/\n?```\s*$/i, '');
  s = s.trim();

  if (s.startsWith('{') || s.startsWith('[')) {
    const lastBrace = s.lastIndexOf(s.startsWith('{') ? '}' : ']');
    if (lastBrace > 0) return s.slice(0, lastBrace + 1);
    return s;
  }

  const firstObj = s.indexOf('{');
  const firstArr = s.indexOf('[');
  let start = -1;
  if (firstObj >= 0 && firstArr >= 0) start = Math.min(firstObj, firstArr);
  else start = Math.max(firstObj, firstArr);

  if (start < 0) return s;

  const open = s[start];
  const close = open === '{' ? '}' : ']';
  const last = s.lastIndexOf(close);
  if (last > start) return s.slice(start, last + 1);

  return s.slice(start);
}

/**
 * Escape literal control characters (newlines, tabs, CRs) that appear
 * INSIDE JSON string values. JSON spec doesn't allow raw control chars
 * in strings — they must be \\n, \\r, \\t. Models often emit raw newlines.
 *
 * State-machine: tracks whether we're inside a "..." (with proper escape
 * handling) and only escapes control chars when we are.
 */
function escapeStringControlChars(text: string): string {
  let out = '';
  let inString = false;
  let prevBackslash = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (prevBackslash) {
      out += c;
      prevBackslash = false;
      continue;
    }
    if (c === '\\') {
      out += c;
      prevBackslash = true;
      continue;
    }
    if (c === '"') {
      inString = !inString;
      out += c;
      continue;
    }
    if (inString) {
      const code = c.charCodeAt(0);
      if (c === '\n') out += '\\n';
      else if (c === '\r') out += '\\r';
      else if (c === '\t') out += '\\t';
      else if (code < 0x20) {
        // other low control chars — drop them, they're invisible noise
      } else {
        out += c;
      }
    } else {
      out += c;
    }
  }
  return out;
}

function repairJson(text: string): string {
  // 0. Escape control characters inside JSON string values (MUST run first)
  let s = escapeStringControlChars(text);

  // 1. Trailing commas before } or ]
  s = s.replace(/,(\s*[}\]])/g, '$1');

  // 2. Missing commas across newlines:
  //    end-of-value token (", digit, true/false/null, ], or }) then newline then opening "
  s = s.replace(
    /("|\d|true|false|null|\]|\})(\s*\r?\n\s*)"/g,
    '$1,$2"'
  );

  // 3. Missing commas between consecutive object items in an array (multiline)
  s = s.replace(/\}(\s*\r?\n\s*)\{/g, '},$1{');

  // 4. Missing commas between adjacent values on the same line OR with zero whitespace.
  //    Catches: "foo" "bar"  →  "foo", "bar"
  //             "foo""bar"   →  "foo","bar"
  //             "}" "{"      →  "}, {"
  //             "]" "["      →  "], ["
  s = s.replace(/(?<!\\)(["\]\}])(\s*)(?=["\[\{])/g, (m, p1, p2) => {
    // skip if already has a comma somewhere in the gap
    return p2.includes(',') ? m : `${p1},${p2 || ' '}`;
  });

  // 5. Missing commas after numbers / true / false / null
  s = s.replace(/(\d|true|false|null)(\s+)(?=["\[\{])/g, '$1,$2');

  // 6. Unquoted bare words between two quoted strings inside an array
  //    Catches: "item1" some bare text "item2"  →  "item1", "item2"
  //    The bare text is dropped to keep the array structurally valid.
  s = s.replace(/("[^"\n]*")(\s+)([A-Za-z][\w \-]+?)(\s+)(?=")/g, '$1,$4');

  // 7. Curly quotes → ASCII (already done in cleanLLMText, but defensive)
  s = s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'");

  return s;
}

/**
 * Last-resort recovery for simple { key: string[] } schemas.
 * Extracts every quoted string from the response and assembles them under the given key.
 * Used when JSON parsing fails twice and we know the expected shape.
 */
export function recoverStringArray(text: string, key: string): string[] {
  const out: string[] = [];
  // Match double-quoted strings, handling \"
  const stringRe = /"((?:[^"\\]|\\.)*)"/g;
  let m: RegExpExecArray | null;
  // Skip the first match if it's the key itself
  let skipFirstIfKey = true;
  while ((m = stringRe.exec(text)) !== null) {
    const v = m[1].trim();
    if (skipFirstIfKey && v === key) {
      skipFirstIfKey = false;
      continue;
    }
    skipFirstIfKey = false;
    // Skip empty, very short noise, or anything that looks like a JSON key for nested objects
    if (v.length < 2) continue;
    out.push(v);
  }
  return out;
}
