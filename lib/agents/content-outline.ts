import { LLMClient } from '../llm-client';
import { HUMAN_STYLE_GUIDE } from '../human-style';
import { Client, KnowledgeBaseEntry, ContentOutline, OutlineSection } from '../supabase';

export interface ContentOutlineContext {
  topic: string;
  primaryKeywords: string[];
  secondaryKeywords: string[];
  competitorKeywords: string[];
  competitorLsi: string[];
  intentSignals: string[];
  competitorTexts: string;
  client: Client | null;
  knowledgeBase: KnowledgeBaseEntry[];
  userIntent?: string;
  targetWordsMin?: number;
  targetWordsMax?: number;
}

const SCHEMA = `{
  "topic": "the exact topic string back",
  "metaTitle": "SEO title, 50-60 chars, includes primary keyword",
  "metaDescription": "meta description, 140-160 chars, includes primary keyword + value prop",
  "primaryKeywords": ["echo back the user's primary keywords"],
  "secondaryKeywords": ["echo back the user's secondary keywords plus any added"],
  "competitorKeywords": ["echo back the competitor keywords used"],
  "sections": [
    {
      "heading": "H2 heading for this section",
      "purpose": "what this section accomplishes for the reader",
      "keyPoints": ["specific point to make in this section", "another"],
      "targetKeywords": ["which of the keywords this section should naturally weave in"],
      "targetWordCount": 250
    }
  ],
  "totalTargetWordCount": 1800
}`;

function renderClientBlock(client: Client | null, kb: KnowledgeBaseEntry[]): string {
  if (!client) return '';
  const ctx = client.domain_context;
  const ctxBlock = ctx
    ? `Brand: ${ctx.brandName || client.name}
Tagline: ${ctx.tagline || '(none)'}
Industry: ${ctx.industry || '(unknown)'}
Audience: ${ctx.audience || '(unknown)'}
Tone of voice: ${ctx.toneOfVoice || '(unknown)'}
Products/services: ${(ctx.productsOrServices || []).join(', ') || '(none listed)'}`
    : '(no domain context fetched)';

  const kbBlock = kb.length
    ? kb
        .slice(0, 10)
        .map((e, i) => `### KB ${i + 1}: ${e.title}\n${e.content.slice(0, 3000)}`)
        .join('\n\n')
    : '(no knowledge base entries)';

  return `

# Client context (write FOR this brand)
${ctxBlock}

# Client knowledge base, STUDY THESE
The voice, vocabulary, sentence rhythm, and subject-matter expertise on display in these KB entries is the BRAND VOICE. Mirror it. The factual claims here are TRUSTED, prefer them over generic web knowledge.
${kbBlock}`;
}

export async function runContentOutlineAgent(
  llm: LLMClient,
  ctx: ContentOutlineContext
): Promise<ContentOutline> {
  const intentBlock = ctx.userIntent
    ? `

# USER DIRECTION FOR THIS ARTICLE (highest priority)
The user has supplied an explicit direction for how this article should be written. Treat it as the editorial brief — every part of the outline (sections, voice, angle, depth) must respect it. If it conflicts with a generic SEO best practice, the user direction wins.

"${ctx.userIntent}"

`
    : '';

  // Resolve user-supplied word-count target. Either bound can be omitted.
  const minSet = typeof ctx.targetWordsMin === 'number' && ctx.targetWordsMin > 0;
  const maxSet = typeof ctx.targetWordsMax === 'number' && ctx.targetWordsMax > 0;
  let resolvedMin: number | null = null;
  let resolvedMax: number | null = null;
  if (minSet && maxSet) {
    resolvedMin = Math.min(ctx.targetWordsMin!, ctx.targetWordsMax!);
    resolvedMax = Math.max(ctx.targetWordsMin!, ctx.targetWordsMax!);
  } else if (minSet) {
    resolvedMin = ctx.targetWordsMin!;
    resolvedMax = Math.round(ctx.targetWordsMin! * 1.3);
  } else if (maxSet) {
    resolvedMax = ctx.targetWordsMax!;
    resolvedMin = Math.round(ctx.targetWordsMax! * 0.7);
  }

  const wordCountBlock = resolvedMin
    ? `

# TARGET WORD COUNT (HARD CONSTRAINT)
The user has specified a word-count target for this article. Your outline MUST be designed so the resulting article lands inside this range:

  ${resolvedMin} to ${resolvedMax} words total

How to enforce:
1. Set totalTargetWordCount to a value INSIDE this range (pick the midpoint or wherever fits best given the topic).
2. The sum of every section's targetWordCount must EQUAL totalTargetWordCount, ±5%.
3. Distribute words across sections proportionally (Intro 8-12%, Key Highlights 5-8%, body sections split the bulk, Conclusion 6-10%, FAQ 18-25%).
4. If the range is small (under 1200 words), use FEWER body sections (3-4 instead of 6-8) so each section gets at least 200 words.
5. If the range is large (over 3000 words), add MORE body sections (8-10) rather than inflating each one past 500 words.
`
    : '';

  const prompt = `You are a senior SEO content strategist. Design an outline for an article that will outrank competitors for "${ctx.topic}".

${HUMAN_STYLE_GUIDE}

The outline's voiceNotes do NOT appear in the article, but the writer will use them. Apply the human-voice rules to all string values in this output.
${intentBlock}${wordCountBlock}
# Topic
${ctx.topic}

# Primary keywords (must hit)
${ctx.primaryKeywords.length ? ctx.primaryKeywords.join(', ') : '(none provided)'}

# Secondary keywords (weave in naturally)
${ctx.secondaryKeywords.length ? ctx.secondaryKeywords.join(', ') : '(none provided)'}

# Competitor keyword cluster (these terms signal topical authority)
${ctx.competitorKeywords.join(', ') || '(none)'}

# Competitor LSI / related entities
${ctx.competitorLsi.join(', ') || '(none)'}

# Search intent signals competitors use
${ctx.intentSignals.join(', ') || '(none)'}

# Competitor article corpus (for structural reference)
${ctx.competitorTexts.slice(0, 12000)}
${renderClientBlock(ctx.client, ctx.knowledgeBase)}

# Your job
Build a SEO-optimised outline:

1. metaTitle: 50-60 chars, must contain primary keyword near the front
2. metaDescription: 140-160 chars, primary keyword + a value/benefit hook
3. sections (8-12): structured for both SEO and reader value
   - For each section: heading (H2 friendly), purpose, 2-5 keyPoints, targetKeywords (3-6 from the keyword pool), targetWordCount (estimate)
4. totalTargetWordCount: sum of section word counts. ${
    resolvedMin
      ? `User-specified target: aim for ${resolvedMin}-${resolvedMax} words (HARD CONSTRAINT, see section above).`
      : 'Default range: aim 1800-2800 unless competitors are clearly longer or shorter.'
  }

# MANDATORY SECTION ORDER (these 3 are non-negotiable, in this exact order at the top + bottom)

## Section 1 (FIRST, always) — "Introduction"
- heading: "Introduction" (or a topic-appropriate intro heading like "What is X?" — keep it short)
- purpose: "Summarize the entire article in 2-3 paragraphs so the reader gets the gist immediately. Answer the topic directly. This is the TL;DR / executive summary of the WHOLE piece."
- keyPoints: list 3-5 of the highest-level takeaways from across the article (these will become the summary sentences)
- targetWordCount: 180-250 (intentionally short — it's a summary)

## Section 2 (SECOND, always) — "Key Highlights"
- heading: "Key Highlights" (exact wording)
- purpose: "Scannable bullet list of 5-8 standout facts, data points, or takeaways from the article. Reader can skim this in 15 seconds."
- keyPoints: list the 5-8 specific highlights as separate keyPoint strings
- targetWordCount: 120-200 (bullets are short)

## Sections 3 through N-2 — the body
- Cover sub-topics in logical order: definition, mechanism, who/what, how, when, why, comparisons, edge cases, alternatives
- Include sections that competitors collectively cover (don't leave coverage gaps)
- Each body section: 250-400 words

## Section N-1 (second-to-last, always) — "Conclusion"
- heading: "Conclusion" (or a topic-appropriate closing heading like "The Bottom Line", "Final Thoughts", "Wrapping Up" — keep it short)
- purpose: "Close the article with a confident wrap-up: restate the single most important takeaway in fresh words, give the reader 1-2 concrete next steps, and avoid simply repeating the introduction."
- keyPoints: list 3-5 closing points (the main takeaway, recommended next action, who this is right for, common pitfall to avoid, where to learn more)
- targetWordCount: 150-220 (intentionally short — punchy close, not a recap)

## Section N (LAST, always) — "Frequently Asked Questions"
- heading: "Frequently Asked Questions" (exact wording)
- purpose: "Answer the actual People Also Ask (PAA) questions Google users search for around this topic. At least 8 questions."
- keyPoints: list 8-12 SPECIFIC question strings. These should be REAL PAA-style questions a person would type into Google, not made-up filler. Format each keyPoint as the literal question (e.g. "How long does X take to work?", "Is X safe for beginners?", "What's the difference between X and Y?", "Can I do X at home?"). Use the competitor article corpus and the topic to infer what users actually ask. Mix the question types: definitional ("what is"), comparative ("vs"), procedural ("how to"), temporal ("how long"), safety/risk ("is it safe"), cost ("how much"), audience ("for beginners / for X").
- targetWordCount: 400-600 (8+ questions × ~50-70 words each answer)

# Keyword distribution rules
- Primary keyword appears in: metaTitle, metaDescription, first section, at least one H2
- Each section targets 3-6 unique keywords from the combined pool (primary + secondary + competitor)
- Don't repeat the same targetKeyword across more than 3 sections (avoid cannibalization)

# Tone & brand rules
- If a client/brand context is provided, the outline should reflect that brand's industry and audience.
- If client KB entries are provided, surface relevant facts in keyPoints where they fit.
- NEVER use em dashes (—) or en dashes (–) in any string. Use periods or commas.

# JSON rules
- Output ONLY JSON. Start with { end with }.
- No fences, no preface.
- ASCII quotes only.

Schema:
${SCHEMA}`;

  const result = await llm.analyzeWithStructuredOutput<ContentOutline>(
    'contentOutline',
    prompt,
    SCHEMA,
    3500
  );

  // Defensive normalization
  return {
    topic: result.topic || ctx.topic,
    metaTitle: result.metaTitle || '',
    metaDescription: result.metaDescription || '',
    primaryKeywords: result.primaryKeywords || ctx.primaryKeywords,
    secondaryKeywords: result.secondaryKeywords || ctx.secondaryKeywords,
    competitorKeywords: result.competitorKeywords || ctx.competitorKeywords,
    sections: (result.sections || []).map((s: OutlineSection) => ({
      heading: s.heading || '',
      purpose: s.purpose || '',
      keyPoints: s.keyPoints || [],
      targetKeywords: s.targetKeywords || [],
      targetWordCount: typeof s.targetWordCount === 'number' ? s.targetWordCount : undefined,
    })),
    totalTargetWordCount: result.totalTargetWordCount || 0,
  };
}
