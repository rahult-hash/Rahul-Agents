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

  const kbCount = kb.length;
  const kbEntries = kb
    .slice(0, 10)
    .map((e, i) => `### KB ${i + 1}: ${e.title}\n${e.content.slice(0, 3500)}`)
    .join('\n\n');

  if (kbCount === 0) {
    return `

# Brand voice (write FOR this brand)
${ctxBlock}

# Knowledge base
(no KB entries — write from general knowledge but stay on-brand)`;
  }

  return `

# Brand voice (write FOR this brand)
${ctxBlock}

# CLIENT KNOWLEDGE BASE — ${kbCount} ENTRIES — your context for who this client is

Read the KB to understand the client. It tells you:
  (a) How the brand actually writes — voice, vocabulary, sentence rhythm, register.
  (b) What the brand knows and cares about — products, methods, examples, positioning.

How to USE it:
1. VOICE — always mirror the KB's writing style. Match the tone (formal/casual), the sentence rhythm, the vocabulary, the register. This applies whether or not the KB has anything to say on this specific section's topic.
2. EXPERTISE — write at the level of depth the KB demonstrates. If the KB shows deep specialist knowledge, lean into it. If accessible, stay accessible.
3. FACTS — if a KB fact (a number, a product, a case study, a methodology) naturally supports what this section is arguing, weave it in. Use the brand's own framing for facts about itself.
4. CONTRADICTIONS — never contradict the KB.

How NOT to use it:
- Do NOT force KB facts into sections where they don't fit. If the KB has nothing relevant to THIS section, write the section from general knowledge, just in the brand's voice.
- Do NOT quote KB content verbatim as filler.
- Do NOT let KB integration override the user's direction at the top of this prompt.

${kbEntries}`;
}

function lastParagraph(s: string): string {
  const paras = s.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
  return paras[paras.length - 1] || '';
}

function wordCount(s: string): number {
  return s.trim().split(/\s+/).filter(Boolean).length;
}

/**
 * Strip any Q&A residue the model leaked into the intro from the planner's
 * keyPoints. The intro must read as flowing summary prose, never as Q/A.
 *
 * Drops lines that:
 *   - start with "Q:" / "A:" / "Question:" / "Answer:"
 *   - are markdown question headings ("### How does X work?")
 *   - contain "Q → A" style arrow markers
 *   - are standalone question sentences sitting on their own line (the model
 *     sometimes lifts the keyPoint question as a literal sentence at paragraph
 *     start; if the surrounding paragraph already answers it, the question is
 *     pure noise).
 */
function scrubQAResidue(md: string): string {
  // 1. Drop literal Q:/A: prefixes and Q → A arrow patterns line-by-line
  let cleaned = md
    .split('\n')
    .filter((line) => {
      const t = line.trim();
      if (/^Q\s*:/i.test(t)) return false;
      if (/^A\s*:/i.test(t)) return false;
      if (/^Question\s*:/i.test(t)) return false;
      if (/^Answer\s*:/i.test(t)) return false;
      // Drop "### What is X?" style sub-headings inside the intro
      if (/^#{2,4}\s+.+\?$/.test(t)) return false;
      // Drop bullets that are bare questions
      if (/^[-*]\s+.+\?\s*$/.test(t)) return false;
      return true;
    })
    .join('\n');

  // 2. Strip "Q: ... → A:" style fragments that survived inside a paragraph
  cleaned = cleaned.replace(/\bQ\s*:\s*[^→\n]+→\s*A\s*:\s*/gi, '');

  // 3. Collapse any 3+ blank lines that the deletions opened up
  cleaned = cleaned.replace(/\n{3,}/g, '\n\n');

  return cleaned.trim();
}

/**
 * Truncate text to maxWords, preferring to cut at a sentence boundary.
 * Returns the trimmed string with proper sentence-ending punctuation.
 */
function truncateToWords(text: string, maxWords: number): string {
  const words = text.split(/\s+/);
  if (words.length <= maxWords) return text;
  const slice = words.slice(0, maxWords).join(' ');
  // Prefer cutting at the last sentence boundary inside the kept slice
  const lastPunct = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('? '), slice.lastIndexOf('! '));
  if (lastPunct > slice.length * 0.7) {
    return slice.slice(0, lastPunct + 1).trim();
  }
  // Otherwise add a period at the end
  return slice.replace(/[,;:]+$/, '').trim() + '.';
}

/**
 * Physically clamp section output to (maxWords, maxParas) so the user's word/paragraph
 * limits are HARD constraints rather than soft prompt hints. The LLM does not
 * reliably follow length instructions even when phrased as "HARD CONSTRAINT".
 *
 * Handles 3 formats:
 *   - bullet list (Highlights):   "- item\n- item\n…"
 *   - Q&A list (FAQ):             "### Q1\nA1\n\n### Q2\nA2…"
 *   - paragraphs (everything else)
 */
function clampSection(
  md: string,
  opts: { maxWords: number; maxParas: number; isBulletList: boolean; isFaq: boolean }
): string {
  const { maxWords, maxParas, isBulletList, isFaq } = opts;

  // Separate the leading heading line(s) from the body
  const lines = md.split('\n');
  let headingEnd = 0;
  if (lines[0]?.startsWith('## ') || lines[0]?.startsWith('# ')) {
    headingEnd = 1;
    while (headingEnd < lines.length && lines[headingEnd].trim() === '') headingEnd++;
  }
  const heading = lines.slice(0, headingEnd).join('\n').trim();
  const body = lines.slice(headingEnd).join('\n').trim();
  if (!body) return md;

  let trimmedBody = body;

  if (isBulletList) {
    // Keep at most maxParas bullets (paraCount maps roughly to "items")
    const bulletLines = body.split('\n').map((l) => l.trim()).filter(Boolean);
    const bullets: string[] = [];
    let current: string[] = [];
    for (const ln of bulletLines) {
      if (/^[-*]\s/.test(ln)) {
        if (current.length) bullets.push(current.join(' '));
        current = [ln];
      } else {
        current.push(ln);
      }
    }
    if (current.length) bullets.push(current.join(' '));
    const maxBullets = Math.max(5, maxParas + 3); // bullets are short; allow up to 8
    trimmedBody = bullets.slice(0, maxBullets).join('\n');
  } else if (isFaq) {
    // FAQ: each Q is a "### …\nanswer\n\n" block. Don't trim by paragraphs;
    // honour the maxWords cap by dropping trailing Q&As until under budget.
    const blocks = body.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
    const kept: string[] = [];
    let acc = wordCount(heading);
    for (const blk of blocks) {
      const w = wordCount(blk);
      if (acc + w > maxWords && kept.length >= 8) break; // never drop below 8 Q&As
      kept.push(blk);
      acc += w;
    }
    trimmedBody = kept.join('\n\n');
  } else {
    // Plain paragraphs OR mixed paragraph + bullet-list blocks
    // (Intro, Conclusion, body sections). A single "bullet list" of N items
    // counts as ONE block, not N paragraphs.
    const blocks = body.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);
    // Hard cap block count to maxParas
    let kept = blocks.slice(0, maxParas);
    trimmedBody = kept.join('\n\n');
  }

  let assembled = heading ? `${heading}\n\n${trimmedBody}` : trimmedBody;

  // Final word-count clamp — applied to body only so the heading line is preserved
  const total = wordCount(assembled);
  if (total > maxWords) {
    const headingWords = wordCount(heading);
    const budget = Math.max(50, maxWords - headingWords);
    const truncated = truncateToWords(trimmedBody, budget);
    assembled = heading ? `${heading}\n\n${truncated}` : truncated;
  }

  return assembled;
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
      'This is the INTRODUCTION. Write a TIGHT SUMMARY of the topic in 2-3 dense paragraphs. Cover the points in the keyPoints below as flowing narrative prose. Do NOT format as questions and answers. Do NOT write any literal question sentences. Do NOT write "Q:" or "A:" anywhere. Do NOT use a Q&A-style heading. No preamble like "In this article…" — start directly with the substance. A reader who only reads this block should walk away understanding the topic\'s essentials.';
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

  // Block count = paragraphs OR bullet-lists. 1 by default, 2 only for big sections.
  // A bullet list counts as a single block (so "1 short intro sentence + bullet list" = 2 blocks).
  const paraCount = target <= 300 ? 1 : 2;

  let formatNote: string;
  if (isKeyHighlights) {
    formatNote =
      'Format the body as a MARKDOWN BULLET LIST. Use "- " for each bullet. Each bullet is one strong sentence (no paragraphs, no sub-bullets). Produce 5-8 bullets total, each backed by a fact, number, or specific takeaway. No intro sentence before the bullets — just the heading then the bullets.';
  } else if (isFaq) {
    formatNote =
      'This is the FAQ section, structured as REAL "People Also Ask" questions Google users actually search for. Use ### for each question heading. Below each question, give a direct 2-4 sentence answer (1 short paragraph). Include AT LEAST 8 questions. Question style: short, conversational, the way a real person types into Google. Mix the question types: definitional ("What is…"), comparative ("X vs Y"), procedural ("How do I…"), temporal ("How long does…"), safety ("Is X safe…"), cost ("How much does…"), audience ("Is X good for beginners…"). Use the keyPoints below as the seed questions but rewrite them to sound natural if needed. Cover every keyPoint as a distinct Q&A.';
  } else if (isIntro) {
    formatNote = `Use the ## heading exactly as given. Write ${paraCount === 1 ? 'ONE tight paragraph' : `AT MOST ${paraCount} short paragraphs`} of flowing prose. NO bullets, NO sub-headings, NO question marks framing the content, NO "Q:" / "A:" markers, NO Q&A format at all. Just a clean summary. The keyPoints below describe what to cover — convert them into smooth narrative sentences, not into questions.`;
  } else if (isConclusion) {
    formatNote = `Use the ## heading exactly as given. Write ${paraCount === 1 ? 'ONE punchy paragraph' : `AT MOST ${paraCount} paragraphs`}. If you want, the last block can be a 2-3 bullet "next steps" list instead of a paragraph. Stay short.`;
  } else {
    formatNote = `Use the ## heading exactly as given. ${paraCount === 1
      ? 'Write ONE paragraph (preferred) OR ONE short opening sentence + a bullet list. Do NOT write multiple paragraphs.'
      : `Write AT MOST ${paraCount} blocks total. Each block is either a paragraph or a bullet list. Good patterns: (a) one paragraph + one bullet list, or (b) two paragraphs, or (c) one paragraph + one bullet list. Avoid 2 dense paragraphs when bullets would be clearer.`} CHOOSE BULLETS over prose whenever the content is naturally a list (steps, criteria, options, examples, pros/cons, tools, features). CHOOSE PROSE when the content is an explanation, argument, or narrative. Mixing one short prose lead + a bullet list is encouraged.`;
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
${renderClientBlock(ctx.client, ctx.knowledgeBase)}

${HUMAN_STYLE_GUIDE}

# Topic
${ctx.topic}

# Article meta
H1 title of the article (already prepended above your section, do NOT repeat it): ${ctx.outline.metaTitle}
Meta description (for SEO context only, do NOT include in body): ${ctx.outline.metaDescription}
Primary keywords (weave in where natural): ${ctx.outline.primaryKeywords.join(', ')}

# Section to write (section ${index + 1} of ${total})
Heading: ## ${section.heading}
Purpose: ${section.purpose}
Target keywords for this section: ${section.targetKeywords.join(', ') || '(none)'}
Target word count: ${target} words (HARD range: ${minWords}-${maxWords})
Block budget: AT MOST ${paraCount} block${paraCount === 1 ? '' : 's'} (a "block" = one paragraph OR one bullet list; FAQ / highlights follow their own formats described above)
Key points to cover:
${section.keyPoints.map((k) => `- ${k}`).join('\n')}
${previousContext}

# Rules
- ${positionNote}
- ${formatNote}
- WORD COUNT IS A HARD CONSTRAINT. Stay between ${minWords} and ${maxWords} words for this section. Count as you write. STOP when you hit ${maxWords} even if you have more to say — trim less important points instead of going over.
- BLOCK COUNT IS A HARD CONSTRAINT. Do NOT exceed ${paraCount} block${paraCount === 1 ? '' : 's'} total. A bullet list (even with 5 items) is ONE block. Two paragraphs is two blocks. (FAQ / highlights formats follow their own structure above.)
- Cover EVERY key point listed above, but COMBINE related points into the same block. Use bullets if the points are naturally list-like.
- NEVER use em dashes (—) or en dashes (–). Use periods, commas, colons.
- Use contractions. Mix sentence lengths. Active voice. No filler ("In today's world…", "It's important to note…", "Let's dive into…").
- Do not invent stats — use only what's in the KB or widely known.
- Start the output with the markdown heading line (## ${section.heading}). Don\'t add metadata or commentary before it.

# Self-check before output
1. Did you respect the user direction above (if any)?
2. Is your section between ${minWords} and ${maxWords} words?
3. Did you use AT MOST ${paraCount} block${paraCount === 1 ? '' : 's'} (paragraphs + bullet-lists combined; FAQ/highlights exempt)?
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

    // Compute max_tokens from the actual word target so the model PHYSICALLY can't
    // overshoot too far. English ≈ 1.4-1.6 tokens/word. We give 1.8× headroom
    // (model writes long, we clamp afterward). FAQ gets a higher cap because
    // 8+ Q&As are expected and each Q has a heading + answer.
    const sectionTarget = section.targetWordCount || 250;
    const hardCap = isFaqSection
      ? Math.max(3000, Math.ceil(sectionTarget * 2.0) + 200)
      : Math.max(450, Math.ceil(sectionTarget * 1.8) + 100);
    const maxTokens = Math.min(hardCap, 3500);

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

    // Intro must never contain Q&A residue from the planner's keyPoints
    if (isIntroSection) {
      sectionMd = scrubQAResidue(sectionMd);
    }

    // HARD CLAMP — physically trim to user's word + paragraph limits regardless of what the model wrote.
    // Soft prompt constraints don't reliably bind LLM output length, so we enforce it here.
    const sectionMaxWords = Math.ceil(sectionTarget * 1.15);
    const sectionMaxParas = Math.max(2, Math.min(5, Math.round(sectionTarget / 80)));
    sectionMd = clampSection(sectionMd, {
      maxWords: sectionMaxWords,
      maxParas: sectionMaxParas,
      isBulletList: isHighlightsSection,
      isFaq: isFaqSection,
    });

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
