import { LLMClient } from '../llm-client';
import { AnalysisInsights } from '../types';

export interface RewritePlanContext {
 topic: string;
 content: string;
 insights?: AnalysisInsights;
}

export interface RewritePlanSection {
 heading: string;
 purpose: string;
 keyPoints: string[];
}

export interface RewritePlan {
 editorialDirection: string;
 voiceNotes: string;
 outline: RewritePlanSection[];
 mustInclude: string[];
 mustPreserve: string[];
 originalSections: string[];
 mustRemove: string[];
}

const CONTENT_SLICE = 10000;

const SCHEMA = `{
 "editorialDirection": "2-3 sentence editor's brief for the rewrite",
 "voiceNotes": "1-2 sentences on tone, register, audience",
 "outline": [
 {
 "heading": "H2 heading for this section",
 "purpose": "what this section accomplishes for the reader",
 "keyPoints": ["specific point to make", "another specific point"]
 }
 ],
 "mustInclude": ["specific new fact, topic, or angle from the analyst findings that must appear in the rewrite"],
 "mustPreserve": ["specific item ALREADY in the original that must NOT be dropped (named entities, statistics, unique claims, key data, specific examples, expert quotes)"],
 "originalSections": ["named section type detected in the original (e.g. 'FAQ', 'Comparison table', 'Step-by-step guide', 'Glossary', 'Pros and cons', 'Quick takeaways')"],
 "mustRemove": ["specific weakness from the original that must not appear in the rewrite"]
}`;

function buildInsightsBlock(insights?: AnalysisInsights): string {
 if (!insights) return '';
 return `

# Analyst findings
Overall: ${insights.overallSummary}

Missing topics to incorporate:
${insights.missingTopics.map((t, i) => `${i + 1}. ${t}`).join('\n')}

Specific changes flagged:
${insights.recommendedChanges
 .map(
 (c, i) =>
 `${i + 1}. [${c.priority.toUpperCase()}] (${c.category}) ${c.title}, ${c.description}. ${c.action}`
 )
 .join('\n')}

Strategic recommendations:
${insights.recommendations.map((r, i) => `${i + 1}. ${r}`).join('\n')}`;
}

export async function runRewritePlanAgent(
 llm: LLMClient,
 ctx: RewritePlanContext
): Promise<RewritePlan> {
 const prompt = `You are a senior editor designing a rewrite. Output ONLY a structured editorial plan, NOT the rewrite itself.

Topic: "${ctx.topic}"

# Original article
${ctx.content.slice(0, CONTENT_SLICE)}
${buildInsightsBlock(ctx.insights)}

# Your job, in 4 phases

## Phase 1: Scan the original for everything worth keeping
Read the original carefully. Identify:
- Every statistic, percentage, number, dosage, measurement
- Every named entity (person, brand, study, organization, year, location)
- Every unique claim, expert observation, or original framing
- Every concrete example, case, or anecdote
- Every quoted source or citation
- Every key piece of practical detail (a specific tip, step, or warning)

Put these in mustPreserve. The rewrite MUST keep these (paraphrased is fine, but the SUBSTANCE must remain). Do NOT skip this step. A rewrite that loses these is a failed rewrite.

## Phase 2: Detect structural elements in the original
List the SECTION TYPES present in the original. Common types:
- FAQ / Frequently Asked Questions
- Comparison table
- Step-by-step guide
- Glossary / Definitions
- Pros and cons
- Quick takeaways / Key takeaways / TL;DR
- Case study
- Checklist
- Conclusion / Summary
- Call to action

Put every section type you find in originalSections. If the original has an FAQ section, the rewrite MUST also have an FAQ section. Same for every other structural element.

## Phase 3: Build the outline
Design 6-10 sections for the rewrite. Each section has its purpose and 2-4 keyPoints.

Rules:
- Sections should flow logically: reader's first question → core information → action
- Every section type from originalSections must appear as an outline section (so if original has FAQ, outline includes "FAQ" as a section)
- Add NEW sections to incorporate the analyst's missingTopics where they fit naturally
- Outline order can differ from original, but no section type from the original should be skipped

## Phase 4: List musts
- mustInclude: 4-8 NEW things to add (from analyst's missing topics + editorial judgment)
- mustRemove: 3-6 specific weaknesses or template patterns to NOT repeat from the original

# Voice & punctuation rules
- Banned phrases anywhere: "delve into", "navigate the landscape", "in today's world", "robust", "leverage", "moreover", "furthermore"
- NEVER use em dashes (, ) or en dashes (, ) anywhere in your output
- Use contractions in your voice notes

JSON rules: start with {, end with }. No fences. No prose. ASCII quotes only.

Schema:
${SCHEMA}`;

 return await llm.analyzeWithStructuredOutput<RewritePlan>(
 'rewritePlan',
 prompt,
 SCHEMA,
 2500
 );
}
