import { LLMClient } from '../llm-client';
import { HUMAN_STYLE_GUIDE } from '../human-style';

export interface OverallSummaryContext {
 userContent: string;
 competitorTexts: string;
 topic: string;
}

const USER_SLICE = 12000;
const COMPETITOR_SLICE = 15000;

const SCHEMA = `{ "overallSummary": "3-4 sentence editor's verdict" }`;

export async function runOverallSummaryAgent(
 llm: LLMClient,
 ctx: OverallSummaryContext
): Promise<string> {
 const prompt = `You are a senior editor writing a frank, opinionated verdict.

Topic: "${ctx.topic}"

In 3-4 sentences cover:
1. Where this article stands vs the top results (above, at par, below, be honest)
2. The single biggest weakness
3. The biggest strength OR moat (or "no real moat" if true)
4. The most important single change to make

Take a stance. No hedging. No "could" / "may" / "potentially". Use contractions. Mix sentence lengths.

${HUMAN_STYLE_GUIDE}

JSON rules: start with {, end with }. No prose, no fences. ASCII quotes only.

Schema:
${SCHEMA}

# User article
${ctx.userContent.slice(0, USER_SLICE)}

# Competitors
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}`;

 const r = await llm.analyzeWithStructuredOutput<{ overallSummary: string }>(
 'overallSummary', prompt, SCHEMA, 600
 );
 return r.overallSummary || '';
}
