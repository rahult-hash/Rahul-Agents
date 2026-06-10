import { LLMClient } from '../llm-client';
import { CompetitorFetcher } from '../competitor-fetcher';
import { DomainContext } from '../supabase';

export interface DomainContextInput {
  domain: string;
}

const SCHEMA = `{
  "brandName": "the brand's actual name (not the domain string)",
  "tagline": "the brand's one-line positioning, if present",
  "industry": "the vertical the brand operates in (e.g. 'B2B SaaS for HR teams', 'D2C running shoes', 'corporate law firm')",
  "audience": "who the brand serves, specifically",
  "toneOfVoice": "tone descriptors observed (e.g. 'professional, authoritative, plain-spoken' or 'playful, casual, second-person')",
  "productsOrServices": ["specific product or service line 1", "specific service 2"]
}`;

function normalizeUrl(input: string): string {
  let u = input.trim();
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  return u.replace(/\/+$/, '');
}

export async function runDomainContextAgent(
  llm: LLMClient,
  input: DomainContextInput
): Promise<DomainContext> {
  const fetcher = new CompetitorFetcher();
  const base = normalizeUrl(input.domain);

  // Fetch homepage + try a few common context-rich pages
  const candidates = [
    base,
    `${base}/about`,
    `${base}/about-us`,
    `${base}/company`,
  ];

  const fetched: { url: string; text: string }[] = [];
  for (const url of candidates) {
    try {
      const text = await fetcher.fetchContent(url, 3000);
      if (text && text.length > 200) {
        fetched.push({ url, text });
      }
    } catch {
      // ignore individual page failures
    }
    if (fetched.length >= 2) break; // homepage + one about is enough
  }

  if (fetched.length === 0) {
    return {
      brandName: input.domain,
      keyPagesFetched: [],
      rawExtract: '',
    };
  }

  const corpus = fetched
    .map((p, i) => `### Page ${i + 1}: ${p.url}\n${p.text}`)
    .join('\n\n---\n\n');

  const prompt = `You are a brand-research analyst. You have been given the content of one or two pages from a company's website. Extract structured brand context.

# Pages
${corpus.slice(0, 10000)}

# Your job
Identify the brand's identity, positioning, and voice. Be specific and concise. If a field cannot be determined from the pages, return an empty string for it (or empty array for productsOrServices).

# JSON rules
- Output ONLY JSON. Start with {, end with }.
- No fences. No commentary.
- ASCII quotes only.

Schema:
${SCHEMA}`;

  let extracted: Partial<DomainContext> = {};
  let llmError: string | undefined;
  try {
    extracted = await llm.analyzeWithStructuredOutput<Partial<DomainContext>>(
      'domainContext',
      prompt,
      SCHEMA,
      1200
    );
  } catch (err) {
    const msg = (err as Error).message || 'Unknown error';
    console.warn('[domainContext] LLM extraction failed:', msg);
    // Surface common cases clearly
    if (/401|unauthor|invalid x-api-key|authentication/i.test(msg)) {
      llmError = 'LLM authentication failed (401). Check ANTHROPIC_AUTH_TOKEN in .env.local.';
    } else if (/timeout|aborted|504/i.test(msg)) {
      llmError = 'LLM proxy timed out. Try again or use a shorter site.';
    } else {
      llmError = `LLM extraction failed: ${msg.slice(0, 200)}`;
    }
  }

  return {
    brandName: extracted.brandName || input.domain,
    tagline: extracted.tagline || '',
    industry: extracted.industry || '',
    audience: extracted.audience || '',
    toneOfVoice: extracted.toneOfVoice || '',
    productsOrServices: extracted.productsOrServices || [],
    keyPagesFetched: fetched.map((p) => p.url),
    rawExtract: corpus.slice(0, 4000),
    llmError,
  };
}
