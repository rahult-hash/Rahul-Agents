import { LLMClient } from '../llm-client';

export interface ContentDepthContext {
 userContent: string;
 competitorTexts: string;
}

export interface ContentDepthResult {
 score: number;
 reasoning: string;
}

const USER_SLICE = 12000;
const COMPETITOR_SLICE = 15000;

export async function runContentDepthAgent(
 llm: LLMClient,
 ctx: ContentDepthContext
): Promise<ContentDepthResult> {
 const prompt = `You are a senior editor scoring CONTENT DEPTH, how thoroughly the article covers its topic, benchmarked against competitor articles.

# Rubric (0-100)
- Sub-topic breadth: does the user cover the same subtopics as the deepest competitor?
- Explanation depth: are concepts genuinely explained or just named?
- Practical detail: steps, examples, numbers, named entities, or generic prose?
- Treatment of edge cases / nuance, or only the basic happy path?
- Compare to the deepest competitor as the benchmark, NOT the shallowest.

# Scoring
- 90-100: equals or exceeds the deepest competitor on breadth and depth
- 70-89: hits most subtopics; some explanations are thin
- 50-69: covers the basics; misses 2-3 major subtopics from the deepest competitor
- 30-49: surface-level; missing structural pieces
- < 30: too shallow to be useful

Return JSON: { "score": 0-100, "reasoning": "1-2 sentences naming the biggest gap or strength" }

# User article
${ctx.userContent.slice(0, USER_SLICE)}

# Competitor benchmarks
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}`;

 const r = await llm.analyzeWithStructuredOutput<ContentDepthResult>(
 'contentDepth', prompt, undefined, 400
 );
 return {
 score: Math.max(0, Math.min(100, Math.round(r.score || 0))),
 reasoning: r.reasoning || '',
 };
}
