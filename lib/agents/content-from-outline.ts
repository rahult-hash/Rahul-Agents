import { LLMClient } from '../llm-client';
import { HUMAN_STYLE_GUIDE } from '../human-style';
import { Client, ContentOutline, OutlineSection, KnowledgeBaseEntry } from '../supabase';

export interface ContentFromOutlineContext {
  topic: string;
  outline: ContentOutline;
  client: Client | null;
  knowledgeBase: KnowledgeBaseEntry[];
  userIntent?: string;
}

export interface ContentFromOutlineResult {
  generatedContent: string;
  wordCount: number;
}

export type SectionProgressEvent =
  | { type: 'section_start'; index: number; total: number; heading: string }
  | { type: 'section_done'; index: number; total: number; heading: string; wordCount: number };

const SECTION_SCHEMA = `{
  "sectionContent": "the complete markdown for this section, starting with the ## heading line"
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
        .map((e, i) => `### KB ${i + 1}: ${e.title}\n${e.content.slice(0, 3500)}`)
        .join('\n\n')
    : '(no knowledge base entries)';

  return `

# Brand voice (write FOR this brand)
${ctxBlock}

# Knowledge base — STUDY THIS FIRST
The KB below is the brand's actual voice and the facts they trust. Before writing this section:
1. Read every KB entry. Notice the sentence length, the vocabulary, how the brand explains things, what it values.
2. Mirror that voice. If the brand writes punchy and direct, be punchy and direct. If it's warm and conversational, be warm and conversational.
3. Pull SPECIFIC facts, numbers, product details, examples, or claims from the KB into this section wherever they fit naturally. Cite from the KB before reaching for generic knowledge.
4. Never contradict anything in the KB.

${kbBlock}`;
}

function lastParagraph(s: string): string {
  const paras = s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return paras[paras.length - 1] || '';
}

function buildSectionPrompt(
  ctx: ContentFromOutlineContext,
  section: OutlineSection,
  index: number,
  total: number,
  previousTail: string
): string {
  const isFirst = index === 0;
  const isIntro =
    isFirst ||
    /^(introduction|intro|overview|what is)\b/i.test(section.heading);
  const isKeyHighlights = /^key highlights?\b|^highlights?\b|^key takeaways?\b/i.test(
    section.heading
  );
  const isConclusion =
    /^conclusion\b|^the bottom line\b|^final thoughts?\b|^wrap(ping)? up\b|^closing\b|^summary\b/i.test(
      section.heading
    );
  const isFaq = /faq|frequently asked/i.test(section.heading);

  let positionNote: string;
  if (isIntro) {
    positionNote =
      'This is the INTRODUCTION. Write it as a SUMMARY of the entire article (TL;DR / executive summary). Skip preamble like "In this article…". In 2-3 paragraphs, answer the topic directly and tell the reader what the whole article will cover. After reading this section alone, the reader should understand the topic\'s essentials.';
  } else if (isKeyHighlights) {
    positionNote =
      'This is the KEY HIGHLIGHTS section, placed RIGHT AFTER the introduction. It is a scannable list of 5-8 standout facts/takeaways from the article. Reader can skim it in 15 seconds.';
  } else if (isConclusion) {
    positionNote =
      'This is the CONCLUSION, placed right before the FAQ. End the article with confidence. Restate the single most important takeaway in fresh words (do NOT repeat the intro verbatim). Give the reader 1-2 concrete next steps. Keep it short and punchy — 150-220 words. No new arguments, no new evidence, no "in conclusion" preamble.';
  } else {
    positionNote = `This is section ${index + 1} of ${total}. Continue smoothly from the previous section\'s last paragraph (shown below). Don\'t recap what was already said.`;
  }

  // Word-count budget for this specific section (HARD constraint)
  const target = section.targetWordCount || 250;
  const minWords = Math.max(60, Math.floor(target * 0.85));
  const maxWords = Math.ceil(target * 1.15);

  // Paragraph count derived from word target (~75 words per paragraph)
  // Caps so the model doesn't pad with 6+ paragraphs in a 200-word section
  const paraCount = Math.max(2, Math.min(5, Math.round(target / 80)));

  let formatNote: string;
  if (isKeyHighlights) {
    formatNote =
      'Format the body as a MARKDOWN BULLET LIST. Use "- " for each bullet. Each bullet is one strong sentence (no paragraphs, no sub-bullets). Produce 5-8 bullets total, each backed by a fact, number, or specific takeaway. No intro sentence before the bullets — just the heading then the bullets.';
  } else if (isFaq) {
    formatNote =
      'This is the FAQ section, structured as REAL "People Also Ask" questions Google users actually search for. Use ### for each question heading. Below each question, give a direct 2-4 sentence answer (1 short paragraph). Include AT LEAST 8 questions. Question style: short, conversational, the way a real person types into Google. Mix the question types: definitional ("What is…"), comparative ("X vs Y"), procedural ("How do I…"), temporal ("How long does…"), safety ("Is X safe…"), cost ("How much does…"), audience ("Is X good for beginners…"). Use the keyPoints below as the seed questions but rewrite them to sound natural if needed. Cover every keyPoint as a distinct Q&A.';
  } else if (isIntro) {
    formatNote = `Use the ## heading exactly as given. Write EXACTLY ${paraCount} short paragraphs (no more, no fewer) that act as the article's summary. No bullets in this section.`;
  } else if (isConclusion) {
    formatNote = `Use the ## heading exactly as given. Write EXACTLY ${paraCount} tight paragraphs OR ${paraCount - 1} paragraph(s) + a 2-3 bullet "next steps" list. Stay short.`;
  } else {
    formatNote = `Use the ## heading exactly as given. Write EXACTLY ${paraCount} paragraphs of ~${Math.round(target / paraCount)} words each. Do NOT exceed ${paraCount} paragraphs. Cover every key point inside those ${paraCount} paragraphs — combine related points into the same paragraph if needed.`;
  }

  const previousContext = isFirst
    ? ''
    : `\n\n# Previous section ended with\n"${previousTail.slice(0, 600)}"`;

  // User intent goes FIRST — above the human style guide, before anything else — so it has top priority
  const intentBlock = ctx.userIntent
    ? `# USER DIRECTION FOR THIS ARTICLE — HIGHEST PRIORITY
The user has supplied an explicit direction for how this article should be written. Treat it as the editorial brief. Every rule below is subordinate to this. If the user direction conflicts with a default rule (length, tone, structure, depth), the user direction wins.

User direction:
"${ctx.userIntent}"

When you write this section, FIRST re-read the user direction above, then plan how this specific section reflects it.

`
    : '';

  return `${intentBlock}You are a senior journalist writing ONE section of a larger article. Write only this section, in full.

${HUMAN_STYLE_GUIDE}

# Topic
${ctx.topic}

# Article meta
H1 title of the article (already prepended above your section, do NOT repeat it): ${ctx.outline.metaTitle}
Meta description (for SEO context only, do NOT include in body): ${ctx.outline.metaDescription}
Primary keywords (weave in where natural): ${ctx.outline.primaryKeywords.join(', ')}
${renderClientBlock(ctx.client, ctx.knowledgeBase)}

# Section to write (section ${index + 1} of ${total})
Heading: ## ${section.heading}
Purpose: ${section.purpose}
Target keywords for this section: ${section.targetKeywords.join(', ') || '(none)'}
Target word count: ${target} words (HARD range: ${minWords}-${maxWords})
Paragraph budget: EXACTLY ${paraCount} paragraphs (or bullets for the highlights/FAQ formats)
Key points to cover:
${section.keyPoints.map((k) => `- ${k}`).join('\n')}
${previousContext}

# Rules
- ${positionNote}
- ${formatNote}
- WORD COUNT IS A HARD CONSTRAINT. Stay between ${minWords} and ${maxWords} words for this section. Count as you write. STOP when you hit ${maxWords} even if you have more to say — trim less important points instead of going over.
- PARAGRAPH COUNT IS A HARD CONSTRAINT. Do NOT exceed ${paraCount} paragraphs (FAQ / highlights formats follow their own structure, see above).
- Cover EVERY key point listed above, but combine related points into the same paragraph if needed to stay within the paragraph budget.
- NEVER use em dashes (—) or en dashes (–). Use periods, commas, colons.
- Use contractions. Mix sentence lengths. Active voice. No filler ("In today's world…", "It's important to note…", "Let's dive into…").
- Do not invent stats — use only what's in the KB or widely known.
- Start the output with the markdown heading line (## ${section.heading}). Don\'t add metadata or commentary before it.

# Self-check before output
1. Did you respect the user direction above (if any)?
2. Is your section between ${minWords} and ${maxWords} words?
3. Did you use exactly ${paraCount} paragraphs (for non-list formats)?
4. Are there zero em dashes or en dashes?
If any answer is no, rewrite before outputting.

# JSON rules
- Output ONLY JSON matching the schema. Start with { end with }.
- sectionContent is one string. Use \\n for newlines, \\n\\n for paragraph breaks.

Schema:
${SECTION_SCHEMA}`;
}

/**
 * Generates the full article one section at a time.
 * Each LLM call is small (~2000 output tokens) so individual proxy timeouts don't fire.
 * Streams per-section progress via the optional onProgress callback.
 */
export async function runContentFromOutlineAgent(
  llm: LLMClient,
  ctx: ContentFromOutlineContext,
  onProgress?: (event: SectionProgressEvent) => void
): Promise<ContentFromOutlineResult> {
  const sections = ctx.outline.sections;
  const writtenSections: string[] = [];

  for (let i = 0; i < sections.length; i++) {
    const section = sections[i];
    onProgress?.({
      type: 'section_start',
      index: i,
      total: sections.length,
      heading: section.heading,
    });

    const previousTail = i > 0 ? lastParagraph(writtenSections[i - 1]) : '';
    const prompt = buildSectionPrompt(ctx, section, i, sections.length, previousTail);

    // FAQ needs more tokens (8+ Q&As). Highlights/Conclusion are short. Intro is a summary.
    const isFaqSection = /faq|frequently asked/i.test(section.heading);
    const isHighlightsSection = /^key highlights?\b|^highlights?\b|^key takeaways?\b/i.test(
      section.heading
    );
    const isConclusionSection =
      /^conclusion\b|^the bottom line\b|^final thoughts?\b|^wrap(ping)? up\b|^closing\b|^summary\b/i.test(
        section.heading
      );
    const isIntroSection =
      i === 0 || /^(introduction|intro|overview|what is)\b/i.test(section.heading);
    const maxTokens = isFaqSection
      ? 3500
      : isHighlightsSection
      ? 1200
      : isConclusionSection
      ? 1100
      : isIntroSection
      ? 1500
      : 2200;

    let sectionMd = '';
    try {
      const result = await llm.analyzeWithStructuredOutput<{ sectionContent: string }>(
        `contentSection${i + 1}`,
        prompt,
        SECTION_SCHEMA,
        maxTokens
      );
      sectionMd = (result.sectionContent || '').trim();
    } catch (err) {
      // If one section fails, write a placeholder so the rest can continue
      console.warn(`[contentFromOutline] section ${i + 1} failed:`, (err as Error).message);
      sectionMd = `## ${section.heading}\n\n_[Section generation failed: ${(err as Error).message}. Try regenerating.]_`;
    }

    // Ensure section starts with its heading; if model omitted it, prepend
    if (!sectionMd.startsWith(`## ${section.heading}`) && !sectionMd.startsWith('## ')) {
      sectionMd = `## ${section.heading}\n\n${sectionMd}`;
    }

    writtenSections.push(sectionMd);

    onProgress?.({
      type: 'section_done',
      index: i,
      total: sections.length,
      heading: section.heading,
      wordCount: sectionMd.trim().split(/\s+/).filter(Boolean).length,
    });
  }

  // Prepend the H1 title (article title) so the output has a real top-of-article heading
  const title = (ctx.outline.metaTitle || ctx.topic || '').trim();
  const titleBlock = title ? `# ${title}\n\n` : '';
  const generatedContent = titleBlock + writtenSections.join('\n\n');
  return {
    generatedContent,
    wordCount: generatedContent.trim().split(/\s+/).filter(Boolean).length,
  };
}
