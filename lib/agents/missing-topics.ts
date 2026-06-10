import { LLMClient, recoverStringArray } from '../llm-client';

export interface MissingTopicsContext {
  userContent: string;
  competitorTexts: string;
  topic: string;
}

const USER_SLICE = 12000;
const COMPETITOR_SLICE = 15000;

const SCHEMA = `{ "missingTopics": ["specific topic 1", "specific topic 2"] }`;

export async function runMissingTopicsAgent(
  llm: LLMClient,
  ctx: MissingTopicsContext
): Promise<string[]> {
  const prompt = `You are a senior content strategist. Topic: "${ctx.topic}".

Find 3-7 specific topics that competitors cover but the user's article does NOT meaningfully cover.

# Rules
- Each item must be concrete. Bad: "more details". Good: "no section on overpronation vs neutral gait".
- The topic must appear in at least 2 competitors.
- The topic must NOT be substantially covered in the user's article.
- Order by importance (highest impact first).

JSON rules: start with {, end with }. No prose, no fences.

Schema:
${SCHEMA}

# User article
${ctx.userContent.slice(0, USER_SLICE)}

# Competitor articles
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}`;

  try {
    const r = await llm.analyzeWithStructuredOutput<{ missingTopics: string[] }>(
      'missingTopics', prompt, SCHEMA, 800
    );
    return r.missingTopics || [];
  } catch (err) {
    // Permissive fallback: ask in plain-text format and extract strings
    console.warn(`[missingTopics] JSON parse failed, falling back to plain-text mode:`, (err as Error).message);
    const plainPrompt = `${prompt}\n\nIMPORTANT FALLBACK FORMAT: the previous JSON failed. Instead, output ONE topic per line. No bullets, no numbering, no quotes. Just plain lines. Maximum 7 lines.`;
    const plain = await llm.chat('missingTopicsFallback', [{ role: 'user', content: plainPrompt }], { maxTokens: 600 });
    const items = plain
      .split(/\r?\n/)
      .map((s) => s.replace(/^[\s\-*\d.):]+/, '').trim())
      .filter((s) => s.length > 5 && s.length < 300);
    if (items.length > 0) return items.slice(0, 7);

    // Last resort: regex-extract any quoted strings from a malformed JSON response
    const fromMalformed = recoverStringArray(plain, 'missingTopics');
    if (fromMalformed.length > 0) return fromMalformed.slice(0, 7);
    return [];
  }
}
