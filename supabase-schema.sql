-- Run this once in your Supabase SQL Editor.
-- Dashboard → SQL Editor → New query → paste → Run.

create extension if not exists "pgcrypto";

-- Clients (brand/domain entities)
create table if not exists clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  domain text not null,
  domain_context jsonb,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists clients_domain_idx on clients (domain);

-- Knowledge base entries per client
create table if not exists knowledge_base (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,
  title text not null,
  content text not null,
  source text,
  created_at timestamptz default now()
);

create index if not exists kb_client_idx on knowledge_base (client_id);

-- Content projects (one per article generation)
create table if not exists content_projects (
  id uuid primary key default gen_random_uuid(),
  client_id uuid references clients(id) on delete cascade,
  topic text not null,
  primary_keywords text[] default '{}',
  secondary_keywords text[] default '{}',
  country text default 'us',
  user_intent text,
  outline jsonb,
  generated_content text,
  status text default 'draft',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists projects_client_idx on content_projects (client_id);
create index if not exists projects_status_idx on content_projects (status);

-- Backfill for installs that already have the table without user_intent
alter table content_projects add column if not exists user_intent text;
alter table content_projects add column if not exists target_words_min integer;
alter table content_projects add column if not exists target_words_max integer;
alter table content_projects add column if not exists target_words_min int;
alter table content_projects add column if not exists target_words_max int;

-- Auto-update updated_at
create or replace function set_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end
$$;

drop trigger if exists clients_updated_at on clients;
create trigger clients_updated_at before update on clients
  for each row execute function set_updated_at();

drop trigger if exists projects_updated_at on content_projects;
create trigger projects_updated_at before update on content_projects
  for each row execute function set_updated_at();

-- Note: Row-Level Security is OFF by default in this schema (single-user app).
-- If you want multi-tenancy later, enable RLS:
--   alter table clients enable row level security;
--   ... and add policies based on auth.uid().
