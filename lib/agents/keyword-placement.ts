import { LLMClient } from '../llm-client';

export interface KeywordPlacementContext {
 userContent: string;
 topic: string;
}

export interface KeywordPlacementResult {
 score: number;
 reasoning: string;
}

const USER_SLICE = 12000;

export async function runKeywordPlacementAgent(
 llm: LLMClient,
 ctx: KeywordPlacementContext
): Promise<KeywordPlacementResult> {
 const prompt = `You are an on-page SEO specialist evaluating keyword strategy for the target query "${ctx.topic}".

# Rubric (0-100)
- Topic + variants present in title, H1, intro, conclusion (heavy weight)
- Natural distribution, no stuffing
- Semantic variants and related entities used (e.g. for "running shoes": "footwear", "trainers", "pronation")
- Penalize: keyword stuffing, awkward insertion, missing from key positions, exact-match repetition

Return JSON: { "score": 0-100, "reasoning": "1-2 sentences" }

# User article
${ctx.userContent.slice(0, USER_SLICE)}`;

 const r = await llm.analyzeWithStructuredOutput<KeywordPlacementResult>(
 'keywordPlacement', prompt, undefined, 400
 );
 return {
 score: Math.max(0, Math.min(100, Math.round(r.score || 0))),
 reasoning: r.reasoning || '',
 };
}
