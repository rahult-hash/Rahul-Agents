import { LLMClient } from '../llm-client';

export interface ReadabilityContext {
 userContent: string;
}

export interface ReadabilityResult {
 score: number;
 reasoning: string;
}

const USER_SLICE = 12000;

export async function runReadabilityAgent(
 llm: LLMClient,
 ctx: ReadabilityContext
): Promise<ReadabilityResult> {
 const prompt = `You are a Flesch-readability specialist. Rate this article's READABILITY (0-100, higher = easier to read).

# Rubric
- Sentence length variation (mixed short and long = good; all medium = bad)
- Paragraph length (short paragraphs = more scannable)
- Plain language vs unexplained jargon
- Heading frequency and clarity
- Use of clarity lines and concrete examples
- White space and bullets where appropriate

# Scoring
- 90-100: 7th-9th grade level, crisp, scannable
- 70-89: clear for an interested non-expert
- 50-69: requires effort; some sections too dense
- < 50: hard to parse, long sentences, no structure, jargon-heavy

Return JSON: { "score": 0-100, "reasoning": "1-2 sentences" }

# User article
${ctx.userContent.slice(0, USER_SLICE)}`;

 const r = await llm.analyzeWithStructuredOutput<ReadabilityResult>(
 'readability', prompt, undefined, 400
 );
 return {
 score: Math.max(0, Math.min(100, Math.round(r.score || 0))),
 reasoning: r.reasoning || '',
 };
}
