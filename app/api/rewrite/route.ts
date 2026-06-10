import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { CompetitorFetcher } from '@/lib/competitor-fetcher';
import {
  runRewritePlanAgent,
  runRewriteContentAgent,
  runRewriteDiffAgent,
} from '@/lib/agents';
import { appendTokenLog, generateRequestId } from '@/lib/token-logger';
import {
  AnalysisInsights,
  RewriteResult,
  TokenUsageReport,
} from '@/lib/types';

interface RewriteRequest {
  topic: string;
  content?: string;
  contentUrl?: string;
  insights?: AnalysisInsights;
}

const RATE_LIMIT_MAX = 50;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const ipHits: Map<string, number[]> = (globalThis as any).__cga_rewriteHits || new Map();
(globalThis as any).__cga_rewriteHits = ipHits;

function isAllowedOrigin(request: NextRequest): boolean {
  const allowList = (process.env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (process.env.NODE_ENV !== 'production') return true;
  if (allowList.length === 0) return true;
  const origin = request.headers.get('origin') || '';
  const referer = request.headers.get('referer') || '';
  return allowList.some((allowed) => origin === allowed || referer.startsWith(allowed));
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

function countWords(text: string): number {
  return text.trim().split(/\s+/).filter(Boolean).length;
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

  const body: RewriteRequest = await request.json();
  const { topic, content: providedContent, contentUrl, insights } = body;

  if (!topic) {
    return NextResponse.json({ error: 'Missing topic' }, { status: 400 });
  }
  if (!providedContent && !contentUrl) {
    return NextResponse.json(
      { error: 'Provide either content or a URL to rewrite.' },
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
          // closed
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
          endpoint: 'rewrite',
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

      try {
        let content = providedContent || '';
        if (!content && contentUrl) {
          emit({ type: 'log', step: 'fetch', message: 'Fetching your article from URL' });
          content = await fetcher.fetchContent(contentUrl, 10000);
          if (!content || content.length < 200) {
            emit({ type: 'error', message: `Could not extract content from ${contentUrl}.` });
            controller.close();
            return;
          }
        }
        if (content.trim().length < 50) {
          emit({ type: 'error', message: 'Content too short to rewrite.' });
          controller.close();
          return;
        }

        emit({ type: 'log', step: 'plan', message: 'Step 1 of 3 · Editor is drafting the plan' });
        const plan = await runRewritePlanAgent(llm, { topic, content, insights });
        emit({ type: 'plan', data: plan });

        emit({ type: 'log', step: 'content', message: 'Step 2 of 3 · Writer is producing the article' });
        const { rewrittenContent } = await runRewriteContentAgent(llm, {
          topic,
          original: content,
          plan,
        });
        emit({ type: 'content', data: { rewrittenContent } });

        emit({ type: 'log', step: 'diff', message: 'Step 3 of 3 · Reviewer is logging changes' });
        const diff = await runRewriteDiffAgent(llm, {
          topic,
          original: content,
          rewritten: rewrittenContent,
        });
        emit({ type: 'diff', data: diff });

        void appendTokenLog({
          timestamp: new Date().toISOString(),
          requestId,
          endpoint: 'rewrite',
          section: '__total__',
          inputTokens: totalIn,
          outputTokens: totalOut,
          totalTokens: totalIn + totalOut,
          model,
          durationMs: Date.now() - startTime,
          meta: { topic },
        });

        const tokenUsage: TokenUsageReport = {
          sections: tokenTotals,
          totalInputTokens: totalIn,
          totalOutputTokens: totalOut,
          model,
        };

        const result: RewriteResult = {
          rewrittenContent,
          changes: diff.changes || [],
          summary: diff.summary || '',
          originalWordCount: countWords(content),
          rewrittenWordCount: countWords(rewrittenContent || ''),
          processingTime: Date.now() - startTime,
          tokenUsage,
        };

        emit({ type: 'done', data: result });
        controller.close();
      } catch (error) {
        console.error('Rewrite failed:', error);
        emit({
          type: 'error',
          message: error instanceof Error ? error.message : 'Rewrite failed',
        });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export const runtime = 'nodejs';
export const maxDuration = 180;
