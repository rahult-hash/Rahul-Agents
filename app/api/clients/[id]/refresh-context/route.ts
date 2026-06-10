import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { runDomainContextAgent } from '@/lib/agents';
import { queryOne, Client } from '@/lib/supabase';
import { appendTokenLog, generateRequestId } from '@/lib/token-logger';

export async function POST(_request: NextRequest, ctx: { params: { id: string } }) {
  try {
    const existing = await queryOne<{ domain: string }>(
      `select domain from clients where id = $1`,
      [ctx.params.id]
    );
    if (!existing) {
      return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    }

    const baseUrl = getLlmConfig().baseUrl;
    const authToken = getLlmConfig().authToken;
    const model = getLlmConfig().model;
    if (!baseUrl || !authToken) {
      return NextResponse.json({ error: 'LLM not configured' }, { status: 500 });
    }

    const requestId = generateRequestId();
    const startMs = Date.now();
    const tokenLogger = (section: string, usage: { inputTokens: number; outputTokens: number }) => {
      void appendTokenLog({
        timestamp: new Date().toISOString(),
        requestId,
        endpoint: 'content/refresh-context',
        section,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.inputTokens + usage.outputTokens,
        model,
        durationMs: Date.now() - startMs,
        meta: { clientId: ctx.params.id },
      });
    };

    const llm = new LLMClient(authToken, baseUrl, model, tokenLogger);
    const domain_context = await runDomainContextAgent(llm, { domain: existing.domain });

    const client = await queryOne<Client>(
      `update clients set domain_context = $1 where id = $2
       returning id, name, domain, domain_context, created_at, updated_at`,
      [JSON.stringify(domain_context), ctx.params.id]
    );

    return NextResponse.json({ client });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to refresh context' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
export const maxDuration = 60;
