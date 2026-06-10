import { NextRequest, NextResponse } from 'next/server';
import { query, queryOne, ContentProject } from '@/lib/supabase';

export async function GET(_request: NextRequest, ctx: { params: { id: string } }) {
  try {
    const project = await queryOne<ContentProject>(
      `select * from content_projects where id = $1`,
      [ctx.params.id]
    );
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to get project' },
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

    if (body.outline !== undefined) {
      updates.push(`outline = $${i++}`);
      values.push(JSON.stringify(body.outline));
    }
    if (typeof body.topic === 'string' && body.topic.trim()) {
      updates.push(`topic = $${i++}`);
      values.push(body.topic.trim());
    }
    if (Array.isArray(body.primaryKeywords)) {
      updates.push(`primary_keywords = $${i++}`);
      values.push(body.primaryKeywords);
    }
    if (Array.isArray(body.secondaryKeywords)) {
      updates.push(`secondary_keywords = $${i++}`);
      values.push(body.secondaryKeywords);
    }
    if (typeof body.status === 'string') {
      updates.push(`status = $${i++}`);
      values.push(body.status);
    }
    if (typeof body.generatedContent === 'string') {
      updates.push(`generated_content = $${i++}`);
      values.push(body.generatedContent);
    }
    if (typeof body.userIntent === 'string' || body.userIntent === null) {
      updates.push(`user_intent = $${i++}`);
      values.push(body.userIntent ? body.userIntent.trim() : null);
    }
    if (body.targetWordsMin !== undefined) {
      const n = typeof body.targetWordsMin === 'number' ? body.targetWordsMin : parseInt(body.targetWordsMin, 10);
      updates.push(`target_words_min = $${i++}`);
      values.push(Number.isFinite(n) && n > 0 ? Math.round(n) : null);
    }
    if (body.targetWordsMax !== undefined) {
      const n = typeof body.targetWordsMax === 'number' ? body.targetWordsMax : parseInt(body.targetWordsMax, 10);
      updates.push(`target_words_max = $${i++}`);
      values.push(Number.isFinite(n) && n > 0 ? Math.round(n) : null);
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No updatable fields provided' }, { status: 400 });
    }

    values.push(ctx.params.id);
    const project = await queryOne<ContentProject>(
      `update content_projects set ${updates.join(', ')} where id = $${i} returning *`,
      values
    );
    if (!project) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
    return NextResponse.json({ project });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to update project' },
      { status: 500 }
    );
  }
}

export async function DELETE(_request: NextRequest, ctx: { params: { id: string } }) {
  try {
    await query(`delete from content_projects where id = $1`, [ctx.params.id]);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to delete project' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
