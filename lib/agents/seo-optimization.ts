import { LLMClient } from '../llm-client';

export interface SeoOptimizationContext {
  userContent: string;
  topic: string;
}

export interface SeoOptimizationResult {
  score: number;
  reasoning: string;
}

const USER_SLICE = 12000;

export async function runSeoOptimizationAgent(
  llm: LLMClient,
  ctx: SeoOptimizationContext
): Promise<SeoOptimizationResult> {
  const prompt = `You are a technical SEO auditor scoring on-page structure for the target query "${ctx.topic}".

# Rubric (0-100)
- Clear heading hierarchy (H1 → H2 → H3, no skipped levels)
- Intro answers the query within the first 2 paragraphs (E-E-A-T / quick-answer)
- Internal-linking opportunities present (related concepts named, anchorable)
- Conclusion or call-to-action
- Skim-friendly structure (lists, tables, bolded key terms)
- Featured-snippet readiness (a tight definition or list near the top)

# Scoring
- 90-100: structurally pristine, snippet-ready
- 70-89: solid structure with 1-2 small misses
- 50-69: usable but missing snippet opportunities or clear hierarchy
- < 50: poor structure (wall of text, no headings, no quick answer)

Return JSON: { "score": 0-100, "reasoning": "1-2 sentences naming the structural verdict" }

# User article
${ctx.userContent.slice(0, USER_SLICE)}`;

  const r = await llm.analyzeWithStructuredOutput<SeoOptimizationResult>(
    'seoOptimization', prompt, undefined, 400
  );
  return {
    score: Math.max(0, Math.min(100, Math.round(r.score || 0))),
    reasoning: r.reasoning || '',
  };
}
