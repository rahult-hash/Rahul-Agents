/**
 * Direct Postgres connection to Supabase using the connection string.
 *
 * Set DATABASE_URL in .env.local to your Supabase Postgres connection string:
 *   postgresql://postgres:<password>@db.<project>.supabase.co:5432/postgres
 *
 * For Vercel production, use the pooler URL (port 6543) to avoid exhausting
 * connections under serverless load:
 *   postgresql://postgres.<project>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres
 */
import { Pool } from 'pg';

let pool: Pool | null = null;

export function getDb(): Pool {
  if (pool) return pool;
  const url = process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  if (!url) {
    throw new Error(
      'DATABASE_URL not set. Add your Supabase Postgres connection string to .env.local. ' +
        'Format: postgresql://postgres:<password>@db.<project>.supabase.co:5432/postgres'
    );
  }
  pool = new Pool({
    connectionString: url,
    ssl: { rejectUnauthorized: false }, // Supabase requires SSL
    max: 10,
  });
  return pool;
}

export async function query<T = any>(text: string, params: any[] = []): Promise<T[]> {
  const db = getDb();
  const result = await db.query(text, params);
  return result.rows as T[];
}

export async function queryOne<T = any>(text: string, params: any[] = []): Promise<T | null> {
  const rows = await query<T>(text, params);
  return rows[0] || null;
}

// Kept for compatibility with existing imports — now throws a clear error.
// Use getDb() / query() instead.
export function getSupabase(): never {
  throw new Error('getSupabase() removed. Use getDb() or query() from lib/supabase.ts.');
}

// Domain types matching the SQL schema

export interface DomainContext {
  brandName?: string;
  tagline?: string;
  industry?: string;
  audience?: string;
  toneOfVoice?: string;
  productsOrServices?: string[];
  keyPagesFetched?: string[];
  rawExtract?: string;
  llmError?: string;
}

export interface Client {
  id: string;
  name: string;
  domain: string;
  domain_context: DomainContext | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeBaseEntry {
  id: string;
  client_id: string;
  title: string;
  content: string;
  source: string | null;
  created_at: string;
}

export interface OutlineSection {
  heading: string;
  purpose: string;
  keyPoints: string[];
  targetKeywords: string[];
  targetWordCount?: number;
}

export interface ContentOutline {
  topic: string;
  metaTitle: string;
  metaDescription: string;
  primaryKeywords: string[];
  secondaryKeywords: string[];
  competitorKeywords: string[];
  sections: OutlineSection[];
  totalTargetWordCount: number;
}

export interface ContentProject {
  id: string;
  client_id: string;
  topic: string;
  primary_keywords: string[];
  secondary_keywords: string[];
  country: string;
  user_intent: string | null;
  target_words_min: number | null;
  target_words_max: number | null;
  outline: ContentOutline | null;
  generated_content: string | null;
  status: 'draft' | 'outline_ready' | 'content_ready' | 'failed';
  created_at: string;
  updated_at: string;
}
