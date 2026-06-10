import { NextRequest, NextResponse } from 'next/server';
import { query, ContentProject } from '@/lib/supabase';

export async function GET(request: NextRequest) {
  try {
    const url = new URL(request.url);
    const clientId = url.searchParams.get('clientId');

    let rows: ContentProject[];
    if (clientId) {
      rows = await query<ContentProject>(
        `select id, client_id, topic, primary_keywords, secondary_keywords, country,
                status, created_at, updated_at
         from content_projects
         where client_id = $1
         order by created_at desc`,
        [clientId]
      );
    } else {
      rows = await query<ContentProject>(
        `select id, client_id, topic, primary_keywords, secondary_keywords, country,
                status, created_at, updated_at
         from content_projects
         order by created_at desc
         limit 50`
      );
    }
    return NextResponse.json({ projects: rows });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to list projects' },
      { status: 500 }
    );
  }
}

export const runtime = 'nodejs';
