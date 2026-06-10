import { NextRequest, NextResponse } from 'next/server';
import { LLMClient } from '@/lib/llm-client';
import { getLlmConfig } from "@/lib/llm-config";
import { query, queryOne, Client } from '@/lib/supabase';
import { runDomainContextAgent } from '@/lib/agents';

export async function GET() {
  try {
    const rows = await query<Client>(
      `select id, name, domain, domain_context, created_at, updated_at
       from clients
       order by created_at desc`
    );
    return NextResponse.json({ clients: rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list clients' },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const name = (body.name || '').trim();
    const domain = (body.domain || '').trim();
    const providedContext = body.domain_context || null;

    if (!name) return NextResponse.json({ error: 'Missing client name' }, { status: 400 });
    if (!domain) return NextResponse.json({ error: 'Missing domain' }, { status: 400 });

    let domainContext = providedContext;

    // Only auto-fetch if caller did not supply context
    if (!domainContext) {
      const baseUrl = getLlmConfig().baseUrl;
      const authToken = getLlmConfig().authToken;
      const model = getLlmConfig().model;
      if (baseUrl && authToken) {
        const llm = new LLMClient(authToken, baseUrl, model);
        try {
          domainContext = await runDomainContextAgent(llm, { domain });
        } catch (err) {
          console.warn('[clients] domain context fetch failed:', (err as Error).message);
        }
      }
    }

    const client = await queryOne<Client>(
      `insert into clients (name, domain, domain_context)
       values ($1, $2, $3)
       returning id, name, domain, domain_context, created_at, updated_at`,
      [name, domain, domainContext ? JSON.stringify(domainContext) : null]
    );

    return NextResponse.json({ client }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to create client' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
export const maxDuration = 60;
