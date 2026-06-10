import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { runContentFromOutlineAgent } from '@/lib/agents';
import {
  query,
  queryOne,
  Client,
  ContentProject,
  KnowledgeBaseEntry,
} from '@/lib/supabase';
import { appendTokenLog, generateRequestId } from '@/lib/token-logger';

export async function POST(_request: NextRequest, ctx: { params: { id: string } }) {
  const startTime = Date.now();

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
          endpoint: 'content/generate',
          section,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          totalTokens: usage.inputTokens + usage.outputTokens,
          model,
          durationMs: now - llmStartMs,
          meta: { projectId: ctx.params.id },
        });
      };

      const llm = new LLMClient(authToken, baseUrl, model, tokenLogger);

      try {
        // 1. Load project
        emit({ type: 'log', step: 'load', message: 'Loading project and outline' });
        const project = await queryOne<ContentProject>(
          `select * from content_projects where id = $1`,
          [ctx.params.id]
        );
        if (!project) {
          emit({ type: 'error', message: 'Project not found' });
          controller.close();
          return;
        }
        if (!project.outline) {
          emit({ type: 'error', message: 'Project has no outline. Generate the outline first.' });
          controller.close();
          return;
        }

        // 2. Load client + KB (if linked)
        let client: Client | null = null;
        let knowledgeBase: KnowledgeBaseEntry[] = [];
        if (project.client_id) {
          client = await queryOne<Client>(
            `select id, name, domain, domain_context, created_at, updated_at
             from clients where id = $1`,
            [project.client_id]
          );
          if (client) {
            knowledgeBase = await query<KnowledgeBaseEntry>(
              `select id, client_id, title, content, source, created_at
               from knowledge_base where client_id = $1
               order by created_at desc`,
              [project.client_id]
            );
            emit({
              type: 'client',
              data: {
                name: client.name,
                domain: client.domain,
                kbCount: knowledgeBase.length,
              },
            });
          }
        }

        // 3. Generate content — section by section
        emit({
          type: 'log',
          step: 'write',
          message: `Writing article · ${project.outline.sections.length} sections`,
        });
        const { generatedContent, wordCount } = await runContentFromOutlineAgent(
          llm,
          {
            topic: project.topic,
            outline: project.outline,
            client,
            knowledgeBase,
            userIntent: project.user_intent || undefined,
          },
          (event) => {
            if (event.type === 'section_start') {
              emit({
                type: 'log',
                step: `section-${event.index}`,
                message: `Section ${event.index + 1} of ${event.total}: ${event.heading}`,
              });
            }
          }
        );

        // 4. Save back
        emit({ type: 'log', step: 'save', message: 'Saving content to project' });
        const updated = await queryOne<ContentProject>(
          `update content_projects
           set generated_content = $1, status = 'content_ready'
           where id = $2
           returning *`,
          [generatedContent, ctx.params.id]
        );

        void appendTokenLog({
          timestamp: new Date().toISOString(),
          requestId,
          endpoint: 'content/generate',
          section: '__total__',
          inputTokens: totalIn,
          outputTokens: totalOut,
          totalTokens: totalIn + totalOut,
          model,
          durationMs: Date.now() - startTime,
          meta: { projectId: ctx.params.id, wordCount },
        });

        emit({
          type: 'done',
          data: {
            generatedContent,
            wordCount,
            project: updated,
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
        console.error('Content generation failed:', error);
        emit({
          type: 'error',
          message: error instanceof Error ? error.message : 'Content generation failed',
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
