import { LLMClient } from '../llm-client';

export interface CompetitorKeywordsContext {
  competitorTexts: string;
  topic: string;
}

const SCHEMA = `{
  "keywords": ["specific keyword 1", "specific keyword 2"],
  "lsi": ["semantic variant or related entity 1", "variant 2"],
  "intentSignals": ["intent-revealing phrase competitors all use"]
}`;

export interface CompetitorKeywords {
  keywords: string[];
  lsi: string[];
  intentSignals: string[];
}

export async function runCompetitorKeywordsAgent(
  llm: LLMClient,
  ctx: CompetitorKeywordsContext
): Promise<CompetitorKeywords> {
  const prompt = `You are an SEO research analyst. Extract the keyword cluster competitors use to rank for "${ctx.topic}".

# Competitor articles
${ctx.competitorTexts.slice(0, 20000)}

# Your job
Produce three lists:
- keywords (10-20): the specific terms 2+ competitors use repeatedly. Include the head term and important long-tail variations. Order by frequency/importance.
- lsi (8-15): semantic variants and related entities that show topical authority (synonyms, sub-concepts, named tools/methods/brands in this space).
- intentSignals (3-6): phrases that reveal what the searcher actually wants ("how to", "best", "vs", "for beginners", "near me", "in 2024", pricing-language, etc.) — only include if multiple competitors use them.

# Rules
- Each keyword should be 1-5 words.
- Do NOT include generic words ("the", "and", "with").
- Order each array by importance/frequency.
- ASCII quotes only.

JSON rules: start with {, end with }. No prose, no fences.

Schema:
${SCHEMA}`;

  const r = await llm.analyzeWithStructuredOutput<CompetitorKeywords>(
    'competitorKeywords',
    prompt,
    SCHEMA,
    1500
  );
  return {
    keywords: r.keywords || [],
    lsi: r.lsi || [],
    intentSignals: r.intentSignals || [],
  };
}
