import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, KnowledgeBaseEntry } from '@/lib/supabase';

export async function POST(request: NextRequest, ctx: { params: { id: string } }) {
  try {
    const body = await request.json();
    const title = (body.title || '').trim();
    const content = (body.content || '').trim();
    const source = body.source || null;

    if (!title || !content) {
      return NextResponse.json({ error: 'title and content are required' }, { status: 400 });
    }
    if (content.length > 200000) {
      return NextResponse.json({ error: 'content too long (max 200k chars)' }, { status: 400 });
    }

    const entry = await queryOne<KnowledgeBaseEntry>(
      `insert into knowledge_base (client_id, title, content, source)
       values ($1, $2, $3, $4)
       returning id, client_id, title, content, source, created_at`,
      [ctx.params.id, title, content, source]
    );

    return NextResponse.json({ entry }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to add knowledge' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest, ctx: { params: { id: string } }) {
  try {
    const url = new URL(request.url);
    const entryId = url.searchParams.get('entryId');
    if (!entryId) {
      return NextResponse.json({ error: 'entryId query param required' }, { status: 400 });
    }
    await query(
      `delete from knowledge_base where id = $1 and client_id = $2`,
      [entryId, ctx.params.id]
    );
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete entry' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
