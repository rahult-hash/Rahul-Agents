import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { CompetitorFetcher } from '@/lib/competitor-fetcher';
import { ContentAnalyzer } from '@/lib/content-analyzer';
import { AnalysisRequest, AnalysisResult, CompetitorSummary } from '@/lib/types';
import { appendTokenLog, generateRequestId } from '@/lib/token-logger';

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

const RATE_LIMIT_MAX = 50;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const ipHits: Map<string, number[]> = (globalThis as any).__cga_ipHits || new Map();
(globalThis as any).__cga_ipHits = ipHits;

function isAllowedOrigin(request: NextRequest): boolean {
  const allowList = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (process.env.NODE_ENV !== 'production') return true;
  if (allowList.length === 0) return true;

  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';
  return allowList.some(
    (allowed) => origin === allowed || referer.startsWith(allowed)
  );
}

function getClientIp(request: NextRequest): string {
  const fwd = request.headers.get('x-forwarded-for') || '';
  const first = fwd.split(',')[0].trim();
  return first || request.headers.get('x-real-ip') || 'unknown';
}

function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - RATE_LIMIT_WINDOW_MS;
  const hits = (ipHits.get(ip) || []).filter((t) => t > cutoff);

  if (hits.length >= RATE_LIMIT_MAX) {
    const retryAfterMs = hits[0] + RATE_LIMIT_WINDOW_MS - now;
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)) };
  }

  hits.push(now);
  ipHits.set(ip, hits);
  return { allowed: true, retryAfterSec: 0 };
}

export async function POST(request: NextRequest) {
  const startTime = Date.now();

  if (!isAllowedOrigin(request)) {
    return NextResponse.json(
      { error: 'Forbidden: requests must come from the app.' },
      { status: 403 }
    );
  }

  const ip = getClientIp(request);
  const limit = checkRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: `Rate limit exceeded (${RATE_LIMIT_MAX}/hour). Try again in ${limit.retryAfterSec}s.` },
      { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
    );
  }

  const body: AnalysisRequest = await request.json();
  const { topic, content, contentUrl, country } = body;

  if (!topic) {
    return NextResponse.json({ error: 'Missing topic' }, { status: 400 });
  }
  if (!content && !contentUrl) {
    return NextResponse.json(
      { error: 'Provide either pasted content or a URL.' },
      { status: 400 }
    );
  }

  const baseUrl = getLlmConfig().baseUrl;
  const authToken = getLlmConfig().authToken;
  const model = getLlmConfig().model;

  if (!baseUrl || !authToken) {
    return NextResponse.json(
      { error: 'LITELLM_BASE_URL or LITELLM_API_KEY not configured.' },
      { status: 500 }
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: Record<string, unknown>) => {
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          // controller already closed
        }
      };

      const requestId = generateRequestId();
      const llmStartMs = Date.now();
      const tokenTotals: Record<string, { inputTokens: number; outputTokens: number }> = {};
      let totalIn = 0;
      let totalOut = 0;
      const tokenLogger = (section: string, usage: { inputTokens: number; outputTokens: number }) => {
        const now = Date.now();
        tokenTotals[section] = usage;
        totalIn += usage.inputTokens;
        totalOut += usage.outputTokens;
        void appendTokenLog({
          timestamp: new Date(now).toISOString(),
          requestId,
          endpoint: 'analyze',
          section,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.inputTokens + usage.outputTokens,
          model,
          durationMs: now - llmStartMs,
          meta: { topic },
        });
      };

      const llm = new LLMClient(authToken, baseUrl, model, tokenLogger);
      const fetcher = new CompetitorFetcher();
      const analyzer = new ContentAnalyzer(llm);

      try {
        emit({ type: 'log', step: 'search', message: `Searching the top of Google for "${topic}"` });

        let userContent = content || '';
        let sourceUrl: string | undefined;
        if (!userContent && contentUrl) {
          emit({ type: 'log', step: 'fetch-user', message: `Fetching your article from URL` });
          userContent = await fetcher.fetchContent(contentUrl, 10000);
          sourceUrl = contentUrl;
          if (!userContent || userContent.length < 200) {
            emit({
              type: 'error',
              message:
                `Could not extract readable article content from ${contentUrl}. ` +
                `This usually means the site blocks server requests, requires JavaScript, ` +
                `or hides its content behind a paywall / cookie wall. ` +
                `Please copy the article text and paste it directly.`,
            });
            controller.close();
            return;
          }
          emit({ type: 'log', step: 'fetch-user-done', message: `Extracted ${userContent.split(/\s+/).length} words from URL` });
        }

        const yourWordCount = countWords(userContent);
        emit({ type: 'userContent', wordCount: yourWordCount });

        const competitors = await fetcher.findCompetitors(topic, 15, country);
        emit({ type: 'log', step: 'found-competitors', message: `Found ${competitors.length} competitors` });

        emit({ type: 'log', step: 'fetch-competitors', message: 'Reading competitor articles' });
        const enrichedCompetitors = await fetcher.enrichCompetitors(competitors);

        const competitorWordCounts = enrichedCompetitors.map((c) =>
          countWords(c.content || '')
        );
        const competitorAvgWordCount =
          competitorWordCounts.length > 0
            ? Math.round(
                competitorWordCounts.reduce((a, b) => a + b, 0) /
                  competitorWordCounts.length
              )
            : 0;

        const competitorSummaries: CompetitorSummary[] = enrichedCompetitors.map(
          (c, i) => ({
            url: c.url,
            title: c.title,
            snippet: c.snippet,
            wordCount: competitorWordCounts[i] || 0,
          })
        );

        emit({ type: 'competitors', data: competitorSummaries, avgWordCount: competitorAvgWordCount });
        emit({ type: 'log', step: 'analyzing', message: 'Scoring six dimensions and writing recommendations' });

        const { scores, insights, informationGainDetail } = await analyzer.analyzeContent(
          userContent,
          topic,
          enrichedCompetitors,
          (event) => {
            if (event.kind === 'score') {
              emit({ type: 'score', key: event.key, value: event.value });
            } else {
              emit({ type: 'insight', key: event.kind, value: event.value });
            }
          }
        );

        void appendTokenLog({
          timestamp: new Date().toISOString(),
          requestId,
          endpoint: 'analyze',
          section: '__total__',
          inputTokens: totalIn,
          outputTokens: totalOut,
          totalTokens: totalIn + totalOut,
          model,
          durationMs: Date.now() - startTime,
          meta: { topic, competitors: enrichedCompetitors.length },
        });

        const result: AnalysisResult = {
          scores,
          insights: {
            ...insights,
            yourWordCount,
            competitorAvgWordCount,
          },
          competitors: competitorSummaries,
          competitorCount: enrichedCompetitors.length,
          processingTime: Date.now() - startTime,
          sourceUrl,
          tokenUsage: {
            sections: tokenTotals,
            totalInputTokens: totalIn,
            totalOutputTokens: totalOut,
            model,
          },
          informationGainDetail,
        };

        emit({ type: 'done', data: result });
        controller.close();
      } catch (error) {
        console.error('Analysis failed:', error);
        emit({
          type: 'error',
          message: error instanceof Error ? error.message : 'Analysis failed',
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export const runtime = 'nodejs';
export const maxDuration = 60;
