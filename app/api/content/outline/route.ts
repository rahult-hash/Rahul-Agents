import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { CompetitorFetcher } from '@/lib/competitor-fetcher';
import {
  runCompetitorKeywordsAgent,
  runContentOutlineAgent,
} from '@/lib/agents';
import {
  query,
  queryOne,
  Client,
  KnowledgeBaseEntry,
  ContentOutline,
  ContentProject,
} from '@/lib/supabase';
import { appendTokenLog, generateRequestId } from '@/lib/token-logger';

interface OutlineRequest {
  topic: string;
  primaryKeywords?: string[];
  secondaryKeywords?: string[];
  country?: string;
  clientId?: string;
  userIntent?: string;
  targetWordsMin?: number | null;
  targetWordsMax?: number | null;
}

export async function POST(request: NextRequest) {
  const startTime = Date.now();
  const body: OutlineRequest = await request.json();
  const topic = (body.topic || '').trim();
  const primaryKeywords = (body.primaryKeywords || []).map((s) => s.trim()).filter(Boolean);
  const secondaryKeywords = (body.secondaryKeywords || []).map((s) => s.trim()).filter(Boolean);
  const country = body.country || 'us';
  const clientId = body.clientId || null;
  const userIntent = (body.userIntent || '').trim() || null;
  const toPosInt = (v: unknown): number | null => {
    const n = typeof v === 'string' ? parseInt(v, 10) : typeof v === 'number' ? v : NaN;
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };
  const targetWordsMin = toPosInt(body.targetWordsMin);
  const targetWordsMax = toPosInt(body.targetWordsMax);

  if (!topic) {
    return NextResponse.json({ error: 'Missing topic' }, { status: 400 });
  }

  const baseUrl = getLlmConfig().baseUrl;
  const authToken = getLlmConfig().authToken;
  const model = getLlmConfig().model;
  if (!baseUrl || !authToken) {
    return NextResponse.json({ error: 'LLM not configured' }, { status: 500 });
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
          endpoint: 'content/outline',
          section,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.inputTokens + usage.outputTokens,
          model,
          durationMs: now - llmStartMs,
          meta: { topic, clientId },
        });
      };

      const llm = new LLMClient(authToken, baseUrl, model, tokenLogger);
      const fetcher = new CompetitorFetcher();

      try {
        // 1. Load client + KB (if clientId given)
        let client: Client | null = null;
        let knowledgeBase: KnowledgeBaseEntry[] = [];
        if (clientId) {
          emit({ type: 'log', step: 'client', message: 'Loading client context' });
          client = await queryOne<Client>(
            `select id, name, domain, domain_context, created_at, updated_at
             from clients where id = $1`,
            [clientId]
          );
          if (!client) {
            emit({ type: 'error', message: 'Client not found' });
            controller.close();
            return;
          }
          knowledgeBase = await query<KnowledgeBaseEntry>(
            `select id, client_id, title, content, source, created_at
             from knowledge_base where client_id = $1
             order by created_at desc`,
            [clientId]
          );
          emit({ type: 'client', data: { client, knowledgeBase } });
        }

        // 2. Search competitors
        emit({ type: 'log', step: 'search', message: `Searching the top of Google for "${topic}"` });
        const competitors = await fetcher.findCompetitors(topic, 15, country);
        emit({ type: 'log', step: 'found', message: `Found ${competitors.length} competitors` });

        // 3. Fetch competitor content
        emit({ type: 'log', step: 'fetch', message: 'Reading competitor articles' });
        const enriched = await fetcher.enrichCompetitors(competitors);
        const competitorTexts = enriched
          .filter((c) => c.content)
          .map((c, i) => `### Competitor ${i + 1}: ${c.title}\n${c.content!}`)
          .join('\n\n---\n\n');
        emit({
          type: 'competitors',
          data: enriched.map((c) => ({
            url: c.url,
            title: c.title,
            snippet: c.snippet,
          })),
        });

        // 4. Extract competitor keywords
        emit({ type: 'log', step: 'keywords', message: 'Extracting competitor keyword cluster' });
        const compKeywords = await runCompetitorKeywordsAgent(llm, { topic, competitorTexts });
        emit({ type: 'competitorKeywords', data: compKeywords });

        // 5. Generate outline
        emit({ type: 'log', step: 'outline', message: 'Generating SEO outline' });
        const outline = await runContentOutlineAgent(llm, {
          topic,
          primaryKeywords,
          secondaryKeywords,
          competitorKeywords: compKeywords.keywords,
          competitorLsi: compKeywords.lsi,
          intentSignals: compKeywords.intentSignals,
          competitorTexts,
          client,
          knowledgeBase,
          userIntent: userIntent || undefined,
          targetWordsMin: targetWordsMin || undefined,
          targetWordsMax: targetWordsMax || undefined,
        });

        // 6. Persist project (always saves; client_id may be null)
        const project = await queryOne<ContentProject>(
          `insert into content_projects
            (client_id, topic, primary_keywords, secondary_keywords, country, user_intent, target_words_min, target_words_max, outline, status)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'outline_ready')
           returning *`,
          [
            clientId,
            topic,
            primaryKeywords,
            secondaryKeywords,
            country,
            userIntent,
            targetWordsMin,
            targetWordsMax,
            JSON.stringify(outline),
          ]
        );

        void appendTokenLog({
          timestamp: new Date().toISOString(),
          requestId,
          endpoint: 'content/outline',
          section: '__total__',
          inputTokens: totalIn,
          outputTokens: totalOut,
          totalTokens: totalIn + totalOut,
          model,
          durationMs: Date.now() - startTime,
          meta: { topic, clientId, competitors: enriched.length },
        });

        emit({
          type: 'done',
          data: {
            outline,
            project,
            tokenUsage: {
              sections: tokenTotals,
              totalInputTokens: totalIn,
              totalOutputTokens: totalOut,
              model,
            },
            processingTime: Date.now() - startTime,
          },
        });
        controller.close();
      } catch (error) {
        console.error('Outline generation failed:', error);
        emit({
          type: 'error',
          message: error instanceof Error ? error.message : 'Outline generation failed',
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
export const maxDuration = 120;
