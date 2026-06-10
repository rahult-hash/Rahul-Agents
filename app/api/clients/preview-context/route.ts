import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { runDomainContextAgent } from '@/lib/agents';
import { appendTokenLog, generateRequestId } from '@/lib/token-logger';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const domain = (body.domain || '').trim();
    if (!domain) {
      return NextResponse.json({ error: 'Missing domain' }, { status: 400 });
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
        endpoint: 'content/preview-context',
        section,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        totalTokens: usage.inputTokens + usage.outputTokens,
        model,
        durationMs: Date.now() - startMs,
        meta: { domain },
      });
    };

    const llm = new LLMClient(authToken, baseUrl, model, tokenLogger);
    const context = await runDomainContextAgent(llm, { domain });
    return NextResponse.json({ context });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to fetch context' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
export const maxDuration = 60;
