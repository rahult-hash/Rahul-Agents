import { LLMClient } from '../llm-client';

export interface InformationGainContext {
 userContent: string;
 competitorTexts: string;
 topic: string;
}

export type GainType =
 | 'novel-data'
 | 'novel-framing'
 | 'expert-perspective'
 | 'unique-angle'
 | 'practical-detail'
 | 'comparative-framework'
 | 'edge-case-handling'
 | 'recency-update';

export type QueryIntent =
 | 'informational'
 | 'commercial'
 | 'transactional'
 | 'navigational';

export interface InformationGain {
 type: GainType;
 content: string;
 weight: 'high' | 'medium' | 'low';
 evidence: string;
 competitorsCovering: number;
}

export interface InformationGainResult {
 queryIntent: QueryIntent;
 competitorCoverage: string[];
 userCoverage: string[];
 uniqueGains: InformationGain[];
 duplicatedClaims: string[];
 antiGains: string[];
 coverageGaps: string[];
 score: number;
 scoreBreakdown: {
 rawGainPoints: number;
 duplicationPenalty: number;
 hallucinationPenalty: number;
 final: number;
 };
 reasoning: string;
}

const USER_SLICE = 18000;
const COMPETITOR_SLICE = 22000;

const SCHEMA = `{
 "queryIntent": "informational",
 "competitorCoverage": [
 "specific topic / claim / fact covered by 2+ competitors (granular, not vague)"
 ],
 "userCoverage": [
 "specific topic / claim / fact covered by the user's article"
 ],
 "uniqueGains": [
 {
 "type": "novel-data",
 "content": "the specific information gain (paraphrase the user, no verbatim quotes)",
 "weight": "high",
 "evidence": "why this counts as gain, what makes it absent from competitors",
 "competitorsCovering": 0
 }
 ],
 "duplicatedClaims": [
 "specific claim the user makes that 2+ competitors also make (template content)"
 ],
 "antiGains": [
 "something that looks like a gain but is actually filler, hallucination, or repackaging, explain briefly"
 ],
 "coverageGaps": [
 "areas competitors collectively cover but user does not, different from missing topics; these are SUBTOPICS within larger themes the user did cover"
 ],
 "score": 0,
 "scoreBreakdown": {
 "rawGainPoints": 0,
 "duplicationPenalty": 0,
 "hallucinationPenalty": 0,
 "final": 0
 },
 "reasoning": "2-4 sentence editor's verdict on this article's information gain. Be opinionated."
}`;

export async function runInformationGainAgent(
 llm: LLMClient,
 ctx: InformationGainContext
): Promise<InformationGainResult> {
 const prompt = `# ROLE
You are a senior research analyst at a top tech-SEO firm, specialized in measuring Google's INFORMATION GAIN signal (US Patent 11,036,764 B1, "Generating Information Gain Scores for Content").

# WHAT INFORMATION GAIN ACTUALLY MEANS
Google's patent defines information gain as the *additional* information a piece of content provides relative to documents the user has already seen on the topic. The signal favors pages that contribute *new* facts, data, framings, or perspectives, not pages that synthesize what is already on the SERP.

Why this matters:
1. Google explicitly uses (or experimented with) this signal as a ranking factor for the "second page", pages that rerank lower if they duplicate top results.
2. AI Overviews and snippet selection favor content that contributes orthogonal information.
3. Users bounce faster from pages that repeat what they just read, Google measures this via behavior signals tied to information gain.

A good information-gain audit answers: *"After reading the top 5 competitors, what does this article still teach me?"*

# WHAT COUNTS AS GAIN (BE PRECISE)
Real gains:
 - novel-data: a specific number, study citation, dataset, measurement, dosage, percentage, named entity, or statistic NOT present in any competitor
 - novel-framing: a decision tree, mental model, comparison framework, or analytic structure competitors do not use
 - expert-perspective: insider judgment, contraindications, "what the manual won't tell you" type observations
 - unique-angle: an audience or use-case competitors don't speak to (e.g. beginners vs. experts, a specific region, a specific persona)
 - practical-detail: a concrete how-to step, checklist, or troubleshooting item competitors gloss over
 - comparative-framework: a side-by-side comparison, scorecard, or matrix competitors don't include
 - edge-case-handling: covers a non-default scenario, contraindication, exception, or failure mode competitors omit
 - recency-update: references information from after the apparent date of the competitor cluster

NOT gains (these are anti-gains, flag them, do not credit them):
 - Same fact stated in slightly different words ("rephrase gain", fake)
 - Generic platitudes ("recovery takes patience") that competitors also imply
 - Marketing claims without evidence
 - Inflated lists ("10 tips") where 7 are obvious or duplicate competitors
 - Self-referential content ("In this article we will…") that adds no information
 - Hallucinated statistics (numbers that look specific but you cannot verify against the corpus)
 - SEO bloat, restated section openings, repeated definitions
 - Filler caveats ("results may vary", "consult your doctor")

# ANALYTICAL PROCESS

## Pre-phase: Classify the query intent
The bar for "gain" depends on what users searching this query actually need:
- informational: gain is novel facts, framings, depth
- commercial: gain is comparison data, criteria, decision support
- transactional: gain is specific pricing, availability, conversion-focused detail
- navigational: gain is rare; this audit may be less meaningful

## Phase 1, Competitor coverage map (8-15 items)
Read every competitor article. List the specific, granular topics they collectively cover. Be precise:
 Bad: "discusses prostate cancer"
 Good: "states the standard PSA threshold for triggering biopsy is 4 ng/mL"
 Bad: "mentions running shoes"
 Good: "compares neutral vs stability shoes by foot strike pattern"
Aim for the same level of granularity as the example "good" lines above.

## Phase 2, User coverage map (8-15 items)
Do the same for the user's article. Same granularity standard.

## Phase 3, Identify candidate gains
For each item in userCoverage that does not have a clear match in competitorCoverage, treat it as a candidate gain.

For each candidate, record:
 - type (one of the 8 types listed above)
 - content (paraphrased, no verbatim quotes from the article)
 - evidence (a one-sentence reason this is genuinely absent from competitors)
 - competitorsCovering (integer: how many competitors touched this even lightly, 0 = ideal gain)

## Phase 4, Anti-gain detection
Re-examine each candidate gain. If any of these are true, move it to antiGains instead of uniqueGains:
 - The "new" item is the same fact a competitor states with different wording
 - The "new" item is a generic platitude
 - The "new" item appears to be a hallucinated number you cannot verify against the article text
 - The "new" item is filler or template language
This step is critical. Inflating gains is the worst failure mode.

## Phase 5, Weighting
For each surviving gain, assign weight:
 - high: would meaningfully change a reader's decision or understanding; the kind of thing they'd remember and cite
 - medium: worth knowing; would improve the reader's outcome
 - low: minor flavor, true but small impact

Weight floor: if competitorsCovering ≥ 2, the gain cannot be weighted higher than "low". If competitorsCovering ≥ 3, it is not really a gain, exclude it.

## Phase 6, Duplicated claims
List 3-8 specific claims the user makes that 2+ competitors also make. These are template content. The longer this list, the more derivative the article. Aim for specificity:
 Bad: "talks about benefits"
 Good: "uses the same list of 4 stretches every running-shoe competitor includes"

## Phase 7, Coverage gaps (different from missingTopics)
List 3-8 SUBTOPIC gaps within themes the user DID cover. Example: if the user covers "candidate selection" but skips "BMI thresholds" while 3 competitors cover BMI thresholds, that's a coverage gap.

## Phase 8, Scoring math
Compute the score using this exact formula and emit the breakdown:

 rawGainPoints =
 (count of high-weight gains × 12)
 + (count of medium-weight gains × 5)
 + (count of low-weight gains × 1)

 duplicationPenalty = min(40, count of duplicatedClaims × 4)

 hallucinationPenalty = min(30, count of antiGains × 6)

 final = clamp(0, 100, rawGainPoints - duplicationPenalty - hallucinationPenalty + 20)
 (the +20 is a baseline so articles with no clear gain still get a score reflecting effort)

Override final score brackets when these conditions are clearly met (be honest):
 - 90-100: 5+ high-weight gains, novel data or original research present, unique angles competitors miss, ≤2 duplicated claims
 - 70-89: 2-3 high-weight gains OR 4-6 medium gains; meaningful but not category-leading
 - 50-69: 1-2 medium gains; mostly parity with competitors
 - 30-49: marginal originality; heavy paraphrase of common knowledge
 - 10-29: derivative; reads as synthesis of competitor articles
 - 0-9: nothing original; pure template

# OUTPUT RULES
- Return ONLY JSON matching the schema. Start with { and end with }. No fences, no preface, no commentary.
- Use ASCII quotes only. No smart quotes.
- Do NOT include verbatim quotes from the user's article inside any JSON string value, paraphrase.
- Integers stay unquoted (score, scoreBreakdown values, competitorsCovering).
- Use null only where the schema explicitly allows it (no place in this schema does).
- Banned phrases anywhere in your output: "delve into", "navigate the landscape", "in today's world", "robust", "leverage", "utilize", "embark on", "furthermore", "moreover", "needless to say".
- Use contractions in reasoning ("doesn't", "isn't", "it's"). Mix sentence lengths. Active voice.

# TOPIC
"${ctx.topic}"

# USER ARTICLE
${ctx.userContent.slice(0, USER_SLICE)}

# COMPETITOR ARTICLES
${ctx.competitorTexts.slice(0, COMPETITOR_SLICE)}

# SCHEMA (use this exact shape)
${SCHEMA}`;

 const result = await llm.analyzeWithStructuredOutput<InformationGainResult>(
 'informationGain',
 prompt,
 SCHEMA,
 3500
 );

 const clampedScore = Math.max(0, Math.min(100, Math.round(result.score || 0)));

 return {
 queryIntent: result.queryIntent || 'informational',
 competitorCoverage: result.competitorCoverage || [],
 userCoverage: result.userCoverage || [],
 uniqueGains: (result.uniqueGains || []).map((g) => ({
 type: g.type,
 content: g.content,
 weight: g.weight,
 evidence: g.evidence,
 competitorsCovering: Math.max(0, Math.round(g.competitorsCovering ?? 0)),
 })),
 duplicatedClaims: result.duplicatedClaims || [],
 antiGains: result.antiGains || [],
 coverageGaps: result.coverageGaps || [],
 score: clampedScore,
 scoreBreakdown: {
 rawGainPoints: Math.max(0, Math.round(result.scoreBreakdown?.rawGainPoints ?? 0)),
 duplicationPenalty: Math.max(0, Math.round(result.scoreBreakdown?.duplicationPenalty ?? 0)),
 hallucinationPenalty: Math.max(0, Math.round(result.scoreBreakdown?.hallucinationPenalty ?? 0)),
 final: clampedScore,
 },
 reasoning: result.reasoning || '',
 };
}
