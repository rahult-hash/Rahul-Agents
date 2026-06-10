import { LLMClient, recoverStringArray } from '../llm-client';
import { HUMAN_STYLE_GUIDE } from '../human-style';

export interface RecommendationsContext {
 userContent: string;
 competitorTexts: string;
 topic: string;
}

const USER_SLICE = 12000;
const COMPETITOR_SLICE = 15000;

const SCHEMA = `{ "recommendations": ["strategic angle 1", "strategic angle 2"] }`;

export async function runRecommendationsAgent(
 llm: LLMClient,
 ctx: RecommendationsContext
): Promise<string[]> {
 const prompt = `You are a senior content strategist giving editorial direction. Topic: "${ctx.topic}".

Produce 3-5 STRATEGIC recommendations, broader than line-edits. These are about how to reposition or reshape the piece to win.

# Good examples
- "Lead with a 5-minute decision-tree, not the history. Competitor 2 outranks because it answers fastest."
- "The piece reads informational. Add a comparison table to capture transactional intent, none of the competitors have one."
- "Move the technical detail into a collapsible FAQ. Top-ranking competitors all keep the main flow scannable."

# Bad (do not produce these)
- "Improve readability."
- "Add more depth."
- "Use better keywords."

${HUMAN_STYLE_GUIDE}

JSON rules: start with {, end with }. No prose, no fences. Apply the human voice rules to each recommendation.

Schema:
${SCHEMA}

# User article
${ctx.userContent.slice(0, USER_SLICE)}

# Competitor patterns
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}`;

 try {
 const r = await llm.analyzeWithStructuredOutput<{ recommendations: string[] }>(
 'recommendations', prompt, SCHEMA, 1000
 );
 return r.recommendations || [];
 } catch (err) {
 console.warn(`[recommendations] JSON parse failed, falling back to plain-text mode:`, (err as Error).message);
 const plainPrompt = `${prompt}\n\nIMPORTANT FALLBACK FORMAT: the previous JSON failed. Instead, output ONE recommendation per line. No bullets, no numbering, no quotes. Just plain lines. Maximum 5 lines.`;
 const plain = await llm.chat('recommendationsFallback', [{ role: 'user', content: plainPrompt }], { maxTokens: 800 });
 const items = plain
 .split(/\r?\n/)
 .map((s) => s.replace(/^[\s\-*\d.):]+/, '').trim())
 .filter((s) => s.length > 10 && s.length < 500);
 if (items.length > 0) return items.slice(0, 5);

 const fromMalformed = recoverStringArray(plain, 'recommendations');
 if (fromMalformed.length > 0) return fromMalformed.slice(0, 5);
 return [];
 }
}
