import { LLMClient } from '../llm-client';
import { UniqueElement } from '../types';

export interface UniqueElementsContext {
  userContent: string;
  competitorTexts: string;
  topic: string;
}

const USER_SLICE = 12000;
const COMPETITOR_SLICE = 15000;

const SCHEMA = `{
  "uniqueElements": [
    { "type": "topic", "content": "specific description", "confidence": 85 }
  ]
}`;

export async function runUniqueElementsAgent(
  llm: LLMClient,
  ctx: UniqueElementsContext
): Promise<UniqueElement[]> {
  const prompt = `You are a senior content analyst. Topic: "${ctx.topic}".

Find 2-5 things the user's article uniquely covers that NONE (or almost none) of the competitors cover. Be specific and verifiable.

# Rules
- type: "topic" (subject area unique to the user) | "insight" (analytical claim or framing competitors miss) | "angle" (perspective or audience treatment)
- content: paraphrased description (no verbatim quotes from the article)
- confidence (0-100):
  * 90+: clearly absent from all reviewed competitors
  * 70-89: rare; one or two competitors touch it lightly
  * 50-69: mentioned by some but user goes substantially deeper
  * < 50: don't include

If there are no genuine unique elements, return an empty array. Do not invent.

JSON rules: start with {, end with }. No prose, no fences. ASCII quotes only.

Schema:
${SCHEMA}

# User article
${ctx.userContent.slice(0, USER_SLICE)}

# Competitor articles
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}`;

  const r = await llm.analyzeWithStructuredOutput<{ uniqueElements: UniqueElement[] }>(
    'uniqueElements', prompt, SCHEMA, 1200
  );
  return r.uniqueElements || [];
}
