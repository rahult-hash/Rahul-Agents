import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, Client, KnowledgeBaseEntry } from '@/lib/supabase';

export async function GET(_request: NextRequest, ctx: { params: { id: string } }) {
  try {
    const id = ctx.params.id;
    const [client, kb] = await Promise.all([
      queryOne<Client>(
        `select id, name, domain, domain_context, created_at, updated_at
         from clients where id = $1`,
        [id]
      ),
      query<KnowledgeBaseEntry>(
        `select id, client_id, title, content, source, created_at
         from knowledge_base
         where client_id = $1
         order by created_at desc`,
        [id]
      ),
    ]);

    if (!client) return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    return NextResponse.json({ client, knowledgeBase: kb });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to get client' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest, ctx: { params: { id: string } }) {
  try {
    const body = await request.json();
    const updates: string[] = [];
    const values: any[] = [];
    let i = 1;

    if (body.domain_context !== undefined) {
      updates.push(`domain_context = $${i++}`);
      values.push(body.domain_context ? JSON.stringify(body.domain_context) : null);
    }
    if (typeof body.name === 'string' && body.name.trim()) {
      updates.push(`name = $${i++}`);
      values.push(body.name.trim());
    }
    if (typeof body.domain === 'string' && body.domain.trim()) {
      updates.push(`domain = $${i++}`);
      values.push(body.domain.trim());
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 });
    }

    values.push(ctx.params.id);
    const client = await queryOne<Client>(
      `update clients set ${updates.join(', ')} where id = $${i}
       returning id, name, domain, domain_context, created_at, updated_at`,
      values
    );
    if (!client) return NextResponse.json({ error: 'Client not found' }, { status: 404 });
    return NextResponse.json({ client });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update client' },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, ctx: { params: { id: string } }) {
  try {
    await query(`delete from clients where id = $1`, [ctx.params.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete client' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
