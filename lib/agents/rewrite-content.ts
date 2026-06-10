import { LLMClient } from '../llm-client';
import { HUMAN_STYLE_GUIDE } from '../human-style';
import { RewritePlan } from './rewrite-plan';

export interface RewriteContentContext {
 topic: string;
 original: string;
 plan: RewritePlan;
}

export interface RewriteContentResult {
 rewrittenContent: string;
}

const ORIGINAL_SLICE = 10000;

const SCHEMA = `{
 "rewrittenContent": "the complete rewritten article, as one string with section headings (markdown ##) and paragraphs separated by blank lines"
}`;

function renderPlan(plan: RewritePlan): string {
 return `## Editorial direction
${plan.editorialDirection}

## Voice notes
${plan.voiceNotes}

## Outline (write EVERY section, in order)
${plan.outline
 .map(
 (s, i) =>
 `${i + 1}. ${s.heading}\n Purpose: ${s.purpose}\n Key points:\n${s.keyPoints
 .map((k) => ` - ${k}`)
 .join('\n')}`
 )
 .join('\n\n')}

## Section types from the original (you MUST include every one)
${plan.originalSections.length > 0
 ? plan.originalSections.map((s, i) => `${i + 1}. ${s}`).join('\n')
 : '(none detected)'}

## Must preserve from the original (each item MUST appear in the rewrite, paraphrased is fine)
${plan.mustPreserve.length > 0
 ? plan.mustPreserve.map((m, i) => `${i + 1}. ${m}`).join('\n')
 : '(none flagged)'}

## Must include (NEW additions on top of the original)
${plan.mustInclude.map((m, i) => `${i + 1}. ${m}`).join('\n')}

## Must remove (do NOT replicate these patterns from the original)
${plan.mustRemove.map((m, i) => `${i + 1}. ${m}`).join('\n')}`;
}

export async function runRewriteContentAgent(
 llm: LLMClient,
 ctx: RewriteContentContext
): Promise<RewriteContentResult> {
 const prompt = `You are a senior journalist writing the actual rewritten article. Another editor has produced the plan below. Execute it faithfully.

${HUMAN_STYLE_GUIDE}

The rewrittenContent MUST follow every voice rule above. Aim for at least 60% human-detector score.

Topic: "${ctx.topic}"

# Editorial plan to execute
${renderPlan(ctx.plan)}

# Original article (reference, replace it, but keep everything in mustPreserve)
${ctx.original.slice(0, ORIGINAL_SLICE)}

# Output rules, STRICT

## Completeness (the most common failure mode)
- Write EVERY section in the outline. Do not skip any. Do not summarize. Do not truncate.
- If "FAQ" appears in originalSections or the outline, include a complete FAQ section with at least 5 question/answer pairs.
- If a comparison table or list was in the original, include it (use markdown tables or bullet lists).
- Every item in mustPreserve MUST be present somewhere in the rewrite. Each missing item is a failure.
- Every item in mustInclude MUST be present somewhere in the rewrite.
- Length: same length or LONGER than the original. Never shorter.
- Do NOT use the phrase "[continued]" or any placeholder. Write everything.

## Structure
- Use markdown ## for section headings exactly matching the outline headings.
- Open with 1-2 paragraphs that answer the topic directly. No preamble like "In this article...".
- For FAQ sections: use ### for each question, then a paragraph answer below.
- For comparison/criteria sections: use markdown tables or clear bullet lists.

## Punctuation (HARD RULE)
- NEVER use em dashes (, ). NEVER use en dashes (, ). These are AI-detector signals.
- Use periods, commas, colons, or parentheses instead.
- Hyphens in compound words are fine.

## Voice
- Follow the HUMAN_STYLE_GUIDE above. Mix sentence lengths. Use contractions. Active voice.
- Do not invent statistics, citations, or sources. If you reference a number, it comes from the original or is widely known.

# JSON rules
- Output ONLY JSON matching the schema. Start with { end with }.
- rewrittenContent is one string. Use \\n for line breaks and \\n\\n for paragraph breaks.
- No markdown code fences around the JSON.

Schema:
${SCHEMA}`;

 return await llm.analyzeWithStructuredOutput<RewriteContentResult>(
 'rewriteContent',
 prompt,
 SCHEMA,
 6500
 );
}
