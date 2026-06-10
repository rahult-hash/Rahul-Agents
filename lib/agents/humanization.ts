import { LLMClient } from '../llm-client';

export interface HumanizationContext {
 userContent: string;
}

export interface HumanizationResult {
 score: number;
 reasoning: string;
}

const USER_SLICE = 12000;

export async function runHumanizationAgent(
 llm: LLMClient,
 ctx: HumanizationContext
): Promise<HumanizationResult> {
 const prompt = `You are an AI-content detector calibrated like GPTZero. Rate how HUMAN this article sounds (0-100, where 100 = clearly human, 0 = clearly AI).

# Penalize
- Same sentence structure repeated across paragraphs
- No contractions (it is, do not, will not, all written out)
- Passive voice everywhere ("is administered", "is recommended")
- AI giveaway phrases: "delve into", "navigate the landscape", "in today's world", "furthermore", "moreover", "robust", "leverage", "utilize", "it is important to note", "needless to say"
- Uniform paragraph length
- Generic openers ("The article…", "It is important to note…")
- Lists of perfectly parallel bullet points

# Reward
- Varied sentence lengths (short. then medium with a clause. then a longer one that flows.)
- Contractions used naturally (it's, that's, doesn't)
- Active voice
- Concrete specifics, numbers, examples, named entities
- Clarity lines that translate jargon
- Varied paragraph length
- Personality without opinion

Return JSON: { "score": 0-100, "reasoning": "1-2 sentences naming the strongest signal" }

# User article
${ctx.userContent.slice(0, USER_SLICE)}`;

 const r = await llm.analyzeWithStructuredOutput<HumanizationResult>(
 'humanization', prompt, undefined, 400
 );
 return {
 score: Math.max(0, Math.min(100, Math.round(r.score || 0))),
 reasoning: r.reasoning || '',
 };
}
