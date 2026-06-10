'use client';

import { useEffect, useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { Header } from '@/components/Header';
import { ContentWorkflow } from '@/components/ContentWorkflow';
import type { Client, KnowledgeBaseEntry, ContentProject, DomainContext } from '@/lib/supabase';
import {
  Sparkles,
  FileText,
  Building2,
  Plus,
  Loader2,
  AlertTriangle,
  Globe,
  Search,
  RefreshCw,
  PlayCircle,
  ArrowRight,
  Save,
  X,
  Edit3,
  Upload,
  Trash2,
  Check,
  ChevronRight,
} from 'lucide-react';

type TabKey = 'content' | 'kb' | 'brand';

const TABS: { key: TabKey; label: string; icon: typeof Sparkles }[] = [
  { key: 'content', label: 'Content Generation', icon: Sparkles },
  { key: 'kb', label: 'Knowledge Base', icon: FileText },
  { key: 'brand', label: 'Brand Context', icon: Building2 },
];

export default function ClientHubPage() {
  const params = useParams();
  const router = useRouter();
  const clientId = params?.id as string;

  const [allClients, setAllClients] = useState<Client[]>([]);
  const [client, setClient] = useState<Client | null>(null);
  const [kb, setKb] = useState<KnowledgeBaseEntry[]>([]);
  const [projects, setProjects] = useState<ContentProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<TabKey>('content');
  const [workflowMode, setWorkflowMode] = useState<{ projectId?: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [cs, c, ps] = await Promise.all([
        fetch('/api/clients').then((r) => r.json()),
        fetch(`/api/clients/${clientId}`).then((r) => r.json()),
        fetch(`/api/content/projects?clientId=${clientId}`).then((r) => r.json()),
      ]);
      setAllClients(cs.clients || []);
      if (c.error) throw new Error(c.error);
      setClient(c.client);
      setKb(c.knowledgeBase || []);
      setProjects(ps.projects || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  useEffect(() => { if (clientId) load(); }, [clientId, load]);

  if (loading && !client) {
    return (
      <div className="min-h-screen relative">
        <Header />
        <main className="relative max-w-7xl mx-auto px-6 py-12">
          <div className="card p-12 text-center">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin mx-auto" />
          </div>
        </main>
      </div>
    );
  }

  if (error || !client) {
    return (
      <div className="min-h-screen relative">
        <Header />
        <main className="relative max-w-7xl mx-auto px-6 py-12">
          <div className="card border-rose-200 bg-rose-50 p-6 text-rose-700">{error || 'Client not found'}</div>
          <Link href="/clients" className="text-sm text-brand-600 mt-4 inline-flex items-center gap-1">
            ← Back to clients
          </Link>
        </main>
      </div>
    );
  }

  const ctx = client.domain_context;

  return (
    <div className="min-h-screen relative overflow-x-hidden">
      <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
      <Header />

      <div className="relative max-w-[1400px] mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24 grid grid-cols-1 lg:grid-cols-[280px_minmax(0,1fr)] gap-4 lg:gap-6">
        {/* Sidebar */}
        <Sidebar clients={allClients} activeId={clientId} onAdded={(c) => setAllClients((prev) => [c, ...prev])} />

        {/* Main: content strategy hub. min-w-0 stops long content from blowing out the grid track */}
        <div className="min-w-0">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 mb-6">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-ink mb-1">Content Strategy Hub</h1>
              <p className="text-sm text-zinc-600">
                AI-powered blog suggestions and content calendar management for{' '}
                <span className="font-medium text-ink">{ctx?.brandName || client.name}</span>
              </p>
            </div>
          </div>

          {/* Tabs */}
          <div className="card p-1.5 flex items-center gap-1 mb-6 overflow-x-auto">
            {TABS.map(({ key, label, icon: Icon }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={`flex-1 min-w-[120px] flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-medium transition-all ${
                  activeTab === key
                    ? 'bg-brand-500 text-white shadow-sm shadow-brand-600/30'
                    : 'text-zinc-600 hover:text-ink hover:bg-zinc-50'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </div>

          {/* Tab content */}
          {activeTab === 'content' && (
            <div className="space-y-4">
              {/* Past projects compact list (only if any) */}
              {projects.length > 0 && (
                <PastProjectsStrip
                  projects={projects}
                  activeProjectId={workflowMode?.projectId || ''}
                  onOpen={(id) => setWorkflowMode({ projectId: id })}
                  onNew={() => setWorkflowMode(null)}
                  onDelete={async (id) => {
                    if (!confirm('Delete this project?')) return;
                    await fetch(`/api/content/projects/${id}`, { method: 'DELETE' });
                    setProjects((prev) => prev.filter((p) => p.id !== id));
                    if (workflowMode?.projectId === id) setWorkflowMode(null);
                  }}
                />
              )}

              {/* The actual tool, always visible */}
              <ContentWorkflow
                key={workflowMode?.projectId || 'new'}
                clientId={clientId}
                kbCount={kb.length}
                initialProjectId={workflowMode?.projectId}
                onProjectChanged={() => {
                  fetch(`/api/content/projects?clientId=${clientId}`)
                    .then((r) => r.json())
                    .then((j) => setProjects(j.projects || []));
                }}
              />
            </div>
          )}

          {activeTab === 'kb' && (
            <KnowledgeBaseTab
              clientId={clientId}
              kb={kb}
              setKb={setKb}
            />
          )}

          {activeTab === 'brand' && (
            <BrandContextTab client={client} setClient={setClient} />
          )}
        </div>
      </div>
    </div>
  );
}

function PastProjectsStrip({
  projects, activeProjectId, onOpen, onNew, onDelete,
}: {
  projects: ContentProject[];
  activeProjectId: string;
  onOpen: (id: string) => void;
  onNew: () => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">
          Past projects · {projects.length}
        </div>
        <button
          onClick={onNew}
          className={`text-xs font-medium px-3 py-1.5 rounded-lg transition-all ${
            !activeProjectId ? 'bg-brand-500 text-white' : 'text-brand-600 hover:bg-brand-50'
          }`}
        >
          + New
        </button>
      </div>
      <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {projects.map((p) => {
          const isActive = activeProjectId === p.id;
          return (
            <div
              key={p.id}
              className={`group flex-shrink-0 rounded-lg border p-2.5 min-w-[200px] max-w-[260px] flex items-start gap-2 transition-all ${
                isActive ? 'border-brand-400 bg-brand-50' : 'border-zinc-200 hover:border-brand-300 hover:bg-brand-50/30'
              }`}
            >
              <button onClick={() => onOpen(p.id)} className="flex-1 min-w-0 text-left">
                <div className="text-xs font-medium text-ink truncate">{p.topic}</div>
                <div className="text-[10px] mt-0.5 flex items-center gap-1.5">
                  <span className={`px-1.5 py-0.5 rounded font-mono ${p.status === 'content_ready' ? 'bg-brand-100 text-brand-700' : 'bg-zinc-100 text-zinc-600'}`}>
                    {p.status === 'content_ready' ? 'ready' : 'draft'}
                  </span>
                  <span className="text-zinc-400">{new Date(p.created_at).toLocaleDateString()}</span>
                </div>
              </button>
              <button
                onClick={() => onDelete(p.id)}
                className="text-zinc-300 hover:text-rose-600 transition-colors opacity-0 group-hover:opacity-100"
                aria-label="Delete"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Sidebar({ clients, activeId, onAdded }: { clients: Client[]; activeId: string; onAdded: (c: Client) => void }) {
  const active = clients.find((c) => c.id === activeId);
  return (
    <aside className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto h-fit space-y-4 lg:pr-1">
      {/* Active client card */}
      {active && (
        <div className="card p-4 flex items-center gap-3">
          <div className="relative w-10 h-10 rounded-lg bg-brand-50 border border-brand-200 flex items-center justify-center flex-shrink-0">
            <Globe className="w-4 h-4 text-brand-600" />
            <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <div className="font-semibold text-ink text-sm truncate">
                {active.domain_context?.brandName || active.name}
              </div>
              <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded border border-brand-200 bg-brand-50 text-brand-700">
                Admin
              </span>
            </div>
            <div className="text-xs text-zinc-500 truncate font-mono">{active.domain}</div>
          </div>
        </div>
      )}

      {/* All clients */}
      <div className="card p-4">
        <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">
          <Building2 className="w-3.5 h-3.5" /> Organizations & Domains
        </div>
        <div className="space-y-1 lg:max-h-[55vh] lg:overflow-y-auto lg:-mx-1 lg:px-1">
          {clients.map((c) => {
            const isActive = c.id === activeId;
            return (
              <Link
                key={c.id}
                href={`/clients/${c.id}`}
                className={`flex items-center gap-2.5 px-2 py-2 rounded-lg transition-all ${
                  isActive ? 'bg-brand-50 border border-brand-200' : 'hover:bg-zinc-50 border border-transparent'
                }`}
              >
                <Globe className={`w-3.5 h-3.5 flex-shrink-0 ${isActive ? 'text-brand-600' : 'text-zinc-400'}`} />
                <div className="min-w-0 flex-1">
                  <div className={`text-sm font-medium truncate ${isActive ? 'text-brand-800' : 'text-ink'}`}>
                    {c.domain_context?.brandName || c.name}
                  </div>
                  <div className="text-[11px] text-zinc-500 truncate font-mono">{c.domain}</div>
                </div>
                {isActive && (
                  <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded border border-brand-200 bg-white text-brand-700">
                    Admin
                  </span>
                )}
              </Link>
            );
          })}
        </div>

        <Link
          href="/clients"
          className="mt-3 flex items-center justify-center gap-1.5 px-3 py-2.5 border border-dashed border-zinc-300 hover:border-brand-300 hover:bg-brand-50/30 rounded-lg text-sm font-medium text-zinc-600 hover:text-brand-700 transition-all"
        >
          <Plus className="w-4 h-4" /> Add Domain
        </Link>
      </div>
    </aside>
  );
}

function EmptyState({ icon: Icon, title, message, cta }: { icon: typeof Sparkles; title: string; message: string; cta?: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-zinc-200 border-dashed bg-zinc-50/50 p-12 text-center">
      <Icon className="w-10 h-10 text-zinc-300 mx-auto mb-3" />
      <h3 className="text-base font-semibold text-ink mb-1">{title}</h3>
      <p className="text-sm text-zinc-500 mb-4 max-w-md mx-auto">{message}</p>
      {cta}
    </div>
  );
}

function BrandContextTab({ client, setClient }: { client: Client; setClient: (c: Client) => void }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<DomainContext>(client.domain_context || {});
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const refresh = async () => {
    if (!confirm('Re-fetch brand context from the website? This overwrites the current context.')) return;
    setRefreshing(true);
    try {
      const r = await fetch(`/api/clients/${client.id}/refresh-context`, { method: 'POST' });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed');
      setClient(j.client);
      setDraft(j.client.domain_context || {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setRefreshing(false);
    }
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const r = await fetch(`/api/clients/${client.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain_context: draft }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Failed');
      setClient(j.client);
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setSaving(false);
    }
  };

  const ctx = client.domain_context;

  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-5">
        <div>
          <h2 className="text-xl font-bold text-ink mb-1 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-brand-600" />
            Brand Context
          </h2>
          <p className="text-sm text-zinc-600">Voice and positioning the AI uses when writing for this client.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={refresh} disabled={refreshing} className="ghost-button text-xs disabled:opacity-50">
            {refreshing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            {refreshing ? 'Re-fetching' : 'Re-fetch'}
          </button>
          {!editing ? (
            <button onClick={() => setEditing(true)} className="ghost-button text-xs">
              <Edit3 className="w-3.5 h-3.5" /> Edit
            </button>
          ) : (
            <>
              <button onClick={() => { setDraft(client.domain_context || {}); setEditing(false); }} className="ghost-button text-xs">
                <X className="w-3.5 h-3.5" /> Cancel
              </button>
              <button onClick={save} disabled={saving} className="brand-button text-xs px-3 py-2 disabled:opacity-50">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                {saving ? 'Saving' : 'Save'}
              </button>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700 mb-4">
          <AlertTriangle className="w-4 h-4" /> {error}
        </div>
      )}

      {ctx?.llmError && (
        <div className="flex items-start gap-2 px-4 py-3 rounded-xl border border-amber-200 bg-amber-50 text-sm text-amber-900 mb-4">
          <AlertTriangle className="w-4 h-4 mt-0.5 flex-shrink-0" />
          <div>
            <div className="font-medium mb-0.5">Brand fields couldn't be auto-extracted</div>
            <div className="text-xs text-amber-800">
              {ctx.llmError} The website content WAS fetched ({(ctx.rawExtract || '').length.toLocaleString()} chars) but the LLM
              couldn't structure it. Fill in the fields manually below, or fix the auth and click Re-fetch.
            </div>
          </div>
        </div>
      )}

      {editing ? (
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Brand name" value={draft.brandName || ''} onChange={(v) => setDraft({ ...draft, brandName: v })} />
          <Field label="Tagline" value={draft.tagline || ''} onChange={(v) => setDraft({ ...draft, tagline: v })} />
          <Field label="Industry" value={draft.industry || ''} onChange={(v) => setDraft({ ...draft, industry: v })} />
          <Field label="Audience" value={draft.audience || ''} onChange={(v) => setDraft({ ...draft, audience: v })} />
          <Field label="Tone of voice" value={draft.toneOfVoice || ''} onChange={(v) => setDraft({ ...draft, toneOfVoice: v })} />
          <Field
            label="Products / services · comma-separated"
            value={(draft.productsOrServices || []).join(', ')}
            onChange={(v) => setDraft({ ...draft, productsOrServices: v.split(',').map((s) => s.trim()).filter(Boolean) })}
          />
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <ReadField label="Brand name" value={ctx?.brandName} />
          <ReadField label="Tagline" value={ctx?.tagline} />
          <ReadField label="Industry" value={ctx?.industry} />
          <ReadField label="Audience" value={ctx?.audience} />
          <ReadField label="Voice" value={ctx?.toneOfVoice} />
          <ReadField label="Products/services" value={(ctx?.productsOrServices || []).join(', ')} />
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-700 mb-1">{label}</label>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
      />
    </div>
  );
}

function ReadField({ label, value }: { label: string; value?: string }) {
  return (
    <div className="flex items-baseline gap-3">
      <span className="text-xs uppercase tracking-wider text-zinc-400 w-28 flex-shrink-0">{label}</span>
      <span className="text-zinc-800">{value || <span className="text-zinc-400 italic">not set</span>}</span>
    </div>
  );
}

function KnowledgeBaseTab({ clientId, kb, setKb }: { clientId: string; kb: KnowledgeBaseEntry[]; setKb: (k: KnowledgeBaseEntry[]) => void }) {
  const [showAdd, setShowAdd] = useState(false);

  const deleteKb = async (id: string) => {
    if (!confirm('Delete this KB entry?')) return;
    await fetch(`/api/clients/${clientId}/knowledge?entryId=${id}`, { method: 'DELETE' });
    setKb(kb.filter((e) => e.id !== id));
  };

  return (
    <div className="card p-6">
      <div className="flex items-start justify-between gap-4 mb-5">
        <div>
          <h2 className="text-xl font-bold text-ink mb-1 flex items-center gap-2">
            <FileText className="w-5 h-5 text-brand-600" />
            Knowledge Base
          </h2>
          <p className="text-sm text-zinc-600">
            {kb.length} {kb.length === 1 ? 'entry' : 'entries'} · used as context when generating content for this client
          </p>
        </div>
        <button onClick={() => setShowAdd(true)} className="brand-button text-sm">
          <Plus className="w-4 h-4" /> Add knowledge
        </button>
      </div>

      {kb.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No knowledge yet"
          message="Upload brand voice guides, product specs, FAQs, customer research, anything the writer should know. Supports .docx, .pdf, .csv, .xlsx, .txt, .md, .html."
          cta={
            <button onClick={() => setShowAdd(true)} className="brand-button text-sm">
              <Plus className="w-4 h-4" /> Add first KB entry
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {kb.map((entry) => (
            <KbEntry key={entry.id} entry={entry} onDelete={() => deleteKb(entry.id)} />
          ))}
        </div>
      )}

      {showAdd && (
        <AddKbModal
          clientId={clientId}
          onClose={() => setShowAdd(false)}
          onAdded={(entry) => { setKb([entry, ...kb]); setShowAdd(false); }}
        />
      )}
    </div>
  );
}

function KbEntry({ entry, onDelete }: { entry: KnowledgeBaseEntry; onDelete: () => void }) {
  const [expanded, setExpanded] = useState(false);
  const wordCount = entry.content.trim().split(/\s+/).filter(Boolean).length;
  return (
    <div className="rounded-xl border border-zinc-200 hover:border-zinc-300 bg-white p-4 group">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink truncate">{entry.title}</h3>
          <div className="text-[10px] text-zinc-500 font-mono mt-0.5 flex items-center gap-2">
            <span>{wordCount.toLocaleString()} words</span>
            {entry.source && <span>· source: {entry.source}</span>}
          </div>
        </div>
        <button onClick={onDelete} className="text-zinc-300 hover:text-rose-600 transition-colors p-1 opacity-0 group-hover:opacity-100">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className={`text-xs text-zinc-700 whitespace-pre-wrap leading-relaxed ${expanded ? '' : 'line-clamp-3'}`}>
        {entry.content}
      </div>
      {entry.content.length > 200 && (
        <button onClick={() => setExpanded(!expanded)} className="text-xs text-brand-600 hover:text-brand-700 mt-2">
          {expanded ? 'Show less' : 'Show more'}
        </button>
      )}
    </div>
  );
}

function AddKbModal({ clientId, onClose, onAdded }: { clientId: string; onClose: () => void; onAdded: (e: KnowledgeBaseEntry) => void }) {
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [source, setSource] = useState('');
  const [saving, setSaving] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (file: File) => {
    setError('');
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
    if (!source) setSource(file.name);
    const isPlainText = file.type.startsWith('text/') || /\.(txt|md|markdown|html?|json)$/i.test(file.name);
    if (isPlainText && file.size < 1024 * 1024) {
      try { setContent(await file.text()); return; } catch {}
    }
    setParsing(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const r = await fetch('/api/parse-document', { method: 'POST', body: fd });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Parsing failed');
      setContent(j.text || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Parsing failed');
    } finally { setParsing(false); }
  };

  const save = async () => {
    if (!title.trim() || !content.trim()) return setError('Title and content are required');
    setSaving(true); setError('');
    try {
      const r = await fetch(`/api/clients/${clientId}/knowledge`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), content: content.trim(), source: source.trim() || null }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Save failed');
      onAdded(j.entry);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
    } finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <div className="p-6 border-b border-zinc-200">
          <h2 className="text-xl font-bold text-ink">Add knowledge base entry</h2>
          <p className="text-xs text-zinc-500 mt-1">Brand voice guides, product specs, FAQs, anything the writer should know.</p>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Title</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Brand voice guide" className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Source · optional</label>
            <input type="text" value={source} onChange={(e) => setSource(e.target.value)} placeholder="brand-guide.docx or a URL" className="w-full px-3 py-2 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-medium text-zinc-700">Content</label>
              <label className={`text-xs text-brand-600 hover:text-brand-700 cursor-pointer inline-flex items-center gap-1 ${parsing ? 'opacity-50 pointer-events-none' : ''}`}>
                {parsing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                {parsing ? 'Parsing…' : 'Upload .docx / .pdf / .csv / .xlsx / .txt / .md / .html / .json'}
                <input type="file" accept=".txt,.md,.markdown,.html,.htm,.json,.csv,.docx,.pdf,.xlsx,.xls,.xlsm,.ods,text/*" className="hidden" disabled={parsing} onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); e.target.value = ''; }} />
              </label>
            </div>
            <textarea value={content} onChange={(e) => setContent(e.target.value)} placeholder="Paste content here, or upload a file above…" rows={12} className="w-full px-3 py-2 text-xs font-mono bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 resize-y" />
            <div className="text-[10px] text-zinc-400 mt-1">{content.length.toLocaleString()} chars · {content.trim().split(/\s+/).filter(Boolean).length.toLocaleString()} words</div>
          </div>
          {error && (
            <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
              <AlertTriangle className="w-4 h-4" /> {error}
            </div>
          )}
        </div>
        <div className="p-4 border-t border-zinc-200 flex justify-end gap-3">
          <button onClick={onClose} className="text-sm text-zinc-500 hover:text-ink">Cancel</button>
          <button onClick={save} disabled={saving} className="brand-button disabled:opacity-50">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            {saving ? 'Saving…' : 'Save entry'}
          </button>
        </div>
      </div>
    </div>
  );
}
