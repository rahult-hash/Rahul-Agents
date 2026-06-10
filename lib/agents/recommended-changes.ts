import { LLMClient } from '../llm-client';
import { HUMAN_STYLE_GUIDE } from '../human-style';
import { RecommendedChange } from '../types';

export interface RecommendedChangesContext {
  userContent: string;
  competitorTexts: string;
  topic: string;
}

const USER_SLICE = 12000;
const COMPETITOR_SLICE = 15000;

const SCHEMA = `{
  "recommendedChanges": [
    {
      "priority": "high",
      "category": "content",
      "title": "specific label",
      "description": "what's wrong and why it matters",
      "action": "concrete step the writer can take"
    }
  ]
}`;

export async function runRecommendedChangesAgent(
  llm: LLMClient,
  ctx: RecommendedChangesContext
): Promise<RecommendedChange[]> {
  const prompt = `You are a senior content editor doing a hands-on review. Topic: "${ctx.topic}".

Produce 5-8 CONCRETE recommended changes. Each must be actionable in under 30 minutes by a competent writer.

# Rules per change
- priority: "high" (would meaningfully change ranking or reader value) | "medium" | "low"
- category: "content" | "keyword" | "structure" | "style" | "seo"
- title: a specific label. BAD: "Improve introduction". GOOD: "Open with a counter-intuitive stat, not a question"
- description: name the actual problem with specifics (paraphrase, no verbatim quotes)
- action: an instruction the writer executes today

# Forbidden phrases
"consider", "may", "could", "potentially", "robust", "leverage", "delve into", "explore", "in today's world".

${HUMAN_STYLE_GUIDE}

Apply human-voice rules to description and action fields.

JSON rules: start with {, end with }. No prose, no fences. ASCII quotes only.

Schema:
${SCHEMA}

# User article
${ctx.userContent.slice(0, USER_SLICE)}

# Competitor benchmarks
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}`;

  const r = await llm.analyzeWithStructuredOutput<{ recommendedChanges: RecommendedChange[] }>(
    'recommendedChanges', prompt, SCHEMA, 2200
  );
  return r.recommendedChanges || [];
}
