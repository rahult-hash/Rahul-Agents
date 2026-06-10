'use client';

import { useEffect, useState, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Header } from '@/components/Header';
import type { Client, ContentOutline, ContentProject, KnowledgeBaseEntry, OutlineSection } from '@/lib/supabase';
import {
  ArrowRight,
  ArrowLeft,
  Loader2,
  AlertTriangle,
  FileText,
  PlayCircle,
  Check,
  CircleDot,
  ClipboardCopy,
  Edit3,
  Save,
  List,
  Plus,
  Trash2,
  MoveUp,
  MoveDown,
  XCircle,
  ChevronRight,
  Building2,
  Globe,
  FileBox,
} from 'lucide-react';

const COUNTRIES = [
  { code: 'us', name: 'United States', flag: '🇺🇸' },
  { code: 'in', name: 'India', flag: '🇮🇳' },
  { code: 'gb', name: 'United Kingdom', flag: '🇬🇧' },
  { code: 'ca', name: 'Canada', flag: '🇨🇦' },
  { code: 'au', name: 'Australia', flag: '🇦🇺' },
  { code: 'sg', name: 'Singapore', flag: '🇸🇬' },
  { code: 'ae', name: 'UAE', flag: '🇦🇪' },
  { code: 'de', name: 'Germany', flag: '🇩🇪' },
  { code: 'fr', name: 'France', flag: '🇫🇷' },
  { code: 'es', name: 'Spain', flag: '🇪🇸' },
  { code: '', name: 'Worldwide' },
];

type StreamStep = { id: string; message: string; done: boolean };

export default function ContentPage() {
  return (
    <Suspense fallback={<LoadingShell />}>
      <ContentWorkflow />
    </Suspense>
  );
}

function LoadingShell() {
  return (
    <div className="min-h-screen relative">
      <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
      <Header />
      <main className="relative max-w-5xl mx-auto px-6 py-12">
        <div className="card p-12 text-center">
          <Loader2 className="w-6 h-6 text-brand-600 animate-spin mx-auto" />
        </div>
      </main>
    </div>
  );
}

function ContentWorkflow() {
  const searchParams = useSearchParams();
  const initialClientId = searchParams.get('clientId') || '';

  // Client + KB
  const [clients, setClients] = useState<Client[]>([]);
  const [selectedClientId, setSelectedClientId] = useState(initialClientId);
  const [clientKbCount, setClientKbCount] = useState(0);

  // Form
  const [topic, setTopic] = useState('');
  const [primaryKw, setPrimaryKw] = useState('');
  const [secondaryKw, setSecondaryKw] = useState('');
  const [country, setCountry] = useState('us');

  // Outline phase
  const [outlineLoading, setOutlineLoading] = useState(false);
  const [outlineSteps, setOutlineSteps] = useState<StreamStep[]>([]);
  const [outline, setOutline] = useState<ContentOutline | null>(null);
  const [activeProjectId, setActiveProjectId] = useState('');
  const [outlineEditing, setOutlineEditing] = useState(false);
  const [outlineSaving, setOutlineSaving] = useState(false);

  // Content phase
  const [contentLoading, setContentLoading] = useState(false);
  const [contentSteps, setContentSteps] = useState<StreamStep[]>([]);
  const [generatedContent, setGeneratedContent] = useState('');
  const [generatedWordCount, setGeneratedWordCount] = useState(0);
  const [copied, setCopied] = useState(false);

  // Past projects
  const [projects, setProjects] = useState<ContentProject[]>([]);
  const [error, setError] = useState('');

  // Load clients on mount
  useEffect(() => {
    fetch('/api/clients')
      .then((r) => r.json())
      .then((j) => setClients(j.clients || []))
      .catch(() => {});
  }, []);

  // Load KB count + past projects when client selected
  useEffect(() => {
    if (!selectedClientId) {
      setClientKbCount(0);
      setProjects([]);
      return;
    }
    fetch(`/api/clients/${selectedClientId}`)
      .then((r) => r.json())
      .then((j) => setClientKbCount((j.knowledgeBase || []).length))
      .catch(() => {});
    fetch(`/api/content/projects?clientId=${selectedClientId}`)
      .then((r) => r.json())
      .then((j) => setProjects(j.projects || []))
      .catch(() => {});
  }, [selectedClientId]);

  const refreshProjects = async () => {
    if (!selectedClientId) return;
    const r = await fetch(`/api/content/projects?clientId=${selectedClientId}`);
    const j = await r.json();
    setProjects(j.projects || []);
  };

  const resetWorkflow = () => {
    setOutline(null);
    setActiveProjectId('');
    setOutlineSteps([]);
    setOutlineEditing(false);
    setGeneratedContent('');
    setGeneratedWordCount(0);
    setContentSteps([]);
    setError('');
  };

  const loadProject = async (id: string) => {
    try {
      const r = await fetch(`/api/content/projects/${id}`);
      const j = await r.json();
      if (j.project) {
        const proj: ContentProject = j.project;
        setOutline(proj.outline);
        setTopic(proj.topic);
        setPrimaryKw((proj.primary_keywords || []).join(', '));
        setSecondaryKw((proj.secondary_keywords || []).join(', '));
        setCountry(proj.country || 'us');
        setActiveProjectId(proj.id);
        setGeneratedContent(proj.generated_content || '');
        setGeneratedWordCount(
          proj.generated_content ? proj.generated_content.trim().split(/\s+/).filter(Boolean).length : 0
        );
        setOutlineSteps([]);
        setContentSteps([]);
        setError('');
        setOutlineEditing(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load project');
    }
  };

  const deleteProject = async (id: string) => {
    if (!confirm('Delete this project?')) return;
    await fetch(`/api/content/projects/${id}`, { method: 'DELETE' });
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (activeProjectId === id) resetWorkflow();
  };

  // ===== Outline generation =====
  const generateOutline = async () => {
    if (!topic.trim()) return setError('Topic is required');
    setError('');
    setOutlineLoading(true);
    setOutline(null);
    setOutlineSteps([]);
    setGeneratedContent('');
    setActiveProjectId('');

    const body = {
      topic,
      primaryKeywords: primaryKw.split(',').map((s) => s.trim()).filter(Boolean),
      secondaryKeywords: secondaryKw.split(',').map((s) => s.trim()).filter(Boolean),
      country,
      clientId: selectedClientId || undefined,
    };

    try {
      const response = await fetch('/api/content/outline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) {
        let msg = 'Outline generation failed';
        try { const e = await response.json(); msg = e.error || msg; } catch {}
        throw new Error(msg);
      }
      await consumeStream(response.body, (event) => {
        switch (event.type) {
          case 'log': {
            const id = event.step as string;
            setOutlineSteps((prev) => {
              const exists = prev.find((s) => s.id === id);
              const marked = prev.map((s) => ({ ...s, done: true }));
              if (exists) return marked;
              return [...marked, { id, message: event.message as string, done: false }];
            });
            break;
          }
          case 'done':
            setOutlineSteps((prev) => prev.map((s) => ({ ...s, done: true })));
            setOutline(event.data.outline);
            if (event.data.project?.id) setActiveProjectId(event.data.project.id);
            void refreshProjects();
            break;
          case 'error':
            setError(event.message);
            break;
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setOutlineLoading(false);
    }
  };

  // ===== Save edited outline =====
  const saveOutline = async () => {
    if (!outline || !activeProjectId) return;
    setOutlineSaving(true);
    try {
      await fetch(`/api/content/projects/${activeProjectId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ outline }),
      });
      setOutlineEditing(false);
      void refreshProjects();
    } finally {
      setOutlineSaving(false);
    }
  };

  // ===== Generate content from outline =====
  const generateContent = async () => {
    if (!activeProjectId) return setError('No project to generate from');
    if (outlineEditing) await saveOutline();
    setContentLoading(true);
    setError('');
    setGeneratedContent('');
    setContentSteps([]);
    try {
      const response = await fetch(`/api/content/projects/${activeProjectId}/generate`, {
        method: 'POST',
        headers: { Accept: 'text/event-stream' },
      });
      if (!response.ok || !response.body) {
        let msg = 'Generation failed';
        try { const e = await response.json(); msg = e.error || msg; } catch {}
        throw new Error(msg);
      }
      await consumeStream(response.body, (event) => {
        switch (event.type) {
          case 'log': {
            const id = event.step as string;
            setContentSteps((prev) => {
              const exists = prev.find((s) => s.id === id);
              const marked = prev.map((s) => ({ ...s, done: true }));
              if (exists) return marked;
              return [...marked, { id, message: event.message as string, done: false }];
            });
            break;
          }
          case 'done':
            setContentSteps((prev) => prev.map((s) => ({ ...s, done: true })));
            setGeneratedContent(event.data.generatedContent || '');
            setGeneratedWordCount(event.data.wordCount || 0);
            void refreshProjects();
            break;
          case 'error':
            setError(event.message);
            break;
        }
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed');
    } finally {
      setContentLoading(false);
    }
  };

  const copyContent = async () => {
    await navigator.clipboard.writeText(generatedContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const selectedClient = clients.find((c) => c.id === selectedClientId);

  return (
    <div className="min-h-screen relative">
      <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
      <Header />

      <main className="relative max-w-5xl mx-auto px-6 py-10">
        <div className="mb-6">
          <h1 className="text-3xl font-bold tracking-tight text-ink mb-1">Generate content</h1>
          <p className="text-sm text-zinc-600">
            Pick a client. We use their brand context, knowledge base, and SERP competitors to write an article.
          </p>
        </div>

        {/* Step 1: Client + topic form */}
        {!outline && !outlineLoading && (
          <div className="card p-6 space-y-5">
            {/* Client picker */}
            <div>
              <label className="block text-sm font-medium text-zinc-800 mb-2">
                Client <span className="text-zinc-400">· brand context for this article</span>
              </label>
              {clients.length === 0 ? (
                <div className="rounded-xl border border-zinc-200 border-dashed bg-zinc-50 p-4 text-sm text-zinc-600">
                  No clients yet.{' '}
                  <Link href="/clients" className="text-brand-600 hover:text-brand-700 font-medium">
                    Add your first client →
                  </Link>
                </div>
              ) : (
                <select
                  value={selectedClientId}
                  onChange={(e) => setSelectedClientId(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                >
                  <option value="">No client (generic content)</option>
                  {clients.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} · {c.domain}
                    </option>
                  ))}
                </select>
              )}

              {selectedClient && (
                <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/40 p-3 flex items-start gap-3">
                  <Building2 className="w-4 h-4 text-brand-600 mt-0.5 flex-shrink-0" />
                  <div className="flex-1 text-xs">
                    <div className="font-medium text-brand-800 mb-0.5 flex items-center gap-2">
                      {selectedClient.domain_context?.brandName || selectedClient.name}
                      <Link href={`/clients/${selectedClient.id}`} className="text-brand-600 hover:text-brand-700">
                        ↗
                      </Link>
                    </div>
                    <div className="text-zinc-600 space-y-0.5">
                      {selectedClient.domain_context?.industry && <div>Industry: {selectedClient.domain_context.industry}</div>}
                      {selectedClient.domain_context?.audience && <div>Audience: {selectedClient.domain_context.audience}</div>}
                      <div className="flex items-center gap-1.5 mt-1">
                        <FileBox className="w-3 h-3" />
                        {clientKbCount > 0
                          ? `${clientKbCount} KB ${clientKbCount === 1 ? 'entry' : 'entries'} will be used as context`
                          : 'No KB yet, '}
                        {clientKbCount === 0 && (
                          <Link href={`/clients/${selectedClient.id}`} className="text-brand-600 hover:text-brand-700">
                            add some →
                          </Link>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Topic + country */}
            <div className="grid sm:grid-cols-[1fr_auto] gap-3">
              <div>
                <label className="block text-sm font-medium text-zinc-800 mb-2">
                  Topic <span className="text-zinc-400">· what readers search for</span>
                </label>
                <input
                  type="text"
                  value={topic}
                  onChange={(e) => setTopic(e.target.value)}
                  placeholder="best running shoes for beginners"
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-800 mb-2">Country</label>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="w-full sm:w-44 px-3 py-3 bg-white border border-zinc-200 rounded-xl text-ink focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag ? `${c.flag} ` : ''}{c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Keywords */}
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-zinc-800 mb-2">
                  Primary keywords <span className="text-zinc-400">· comma-separated</span>
                </label>
                <input
                  type="text"
                  value={primaryKw}
                  onChange={(e) => setPrimaryKw(e.target.value)}
                  placeholder="running shoes for beginners"
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-800 mb-2">Secondary keywords</label>
                <input
                  type="text"
                  value={secondaryKw}
                  onChange={(e) => setSecondaryKw(e.target.value)}
                  placeholder="cushioned shoes, stability shoes"
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                />
              </div>
            </div>

            {error && (
              <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
                <AlertTriangle className="w-4 h-4" /> {error}
              </div>
            )}

            <button onClick={generateOutline} className="brand-button w-full py-3.5">
              Step 1 · Generate SEO outline <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Past projects */}
        {selectedClientId && projects.length > 0 && !outline && !outlineLoading && (
          <div className="card p-6 mt-6">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 flex items-center gap-1.5">
                <List className="w-3.5 h-3.5" /> Saved projects for this client
              </div>
              <div className="text-xs text-zinc-400 font-mono">{projects.length}</div>
            </div>
            <div className="grid gap-2">
              {projects.map((p) => (
                <div key={p.id} className="rounded-xl border border-zinc-200 hover:border-brand-300 hover:bg-brand-50/30 transition-all p-3 flex items-center justify-between gap-3">
                  <button onClick={() => loadProject(p.id)} className="flex-1 text-left min-w-0">
                    <div className="text-sm font-medium text-ink truncate">{p.topic}</div>
                    <div className="text-xs text-zinc-500 mt-0.5 flex items-center gap-2 flex-wrap">
                      <span className={`text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded border ${p.status === 'content_ready' ? 'border-brand-200 bg-brand-50 text-brand-700' : 'border-zinc-200 bg-zinc-50 text-zinc-600'}`}>
                        {p.status.replace('_', ' ')}
                      </span>
                      <span className="text-[10px] font-mono text-zinc-500">{p.country.toUpperCase()}</span>
                      <span className="text-[10px] text-zinc-400 font-mono ml-auto">{new Date(p.created_at).toLocaleDateString()}</span>
                    </div>
                  </button>
                  <button onClick={() => deleteProject(p.id)} className="text-zinc-400 hover:text-rose-600 p-1">
                    <XCircle className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Outline progress */}
        {outlineLoading && (
          <div className="card p-6 space-y-4">
            <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">Building outline · live progress</div>
            <ol className="space-y-3">
              {outlineSteps.map((s) => (
                <li key={s.id} className="step-line">
                  <span className={`absolute left-0 top-1 w-4 h-4 rounded-full flex items-center justify-center ${s.done ? 'bg-brand-500' : 'bg-brand-100'}`}>
                    {s.done ? <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} /> : <CircleDot className="w-2.5 h-2.5 text-brand-600 animate-pulse-glow" />}
                  </span>
                  <div className={`text-sm ${s.done ? 'text-zinc-500' : 'text-ink font-medium'}`}>{s.message}</div>
                </li>
              ))}
              {outlineSteps.length === 0 && (
                <li className="text-sm text-zinc-500 flex items-center gap-2">
                  <Loader2 className="w-4 h-4 text-brand-600 animate-spin" />
                  Spinning up…
                </li>
              )}
            </ol>
          </div>
        )}

        {/* Outline view */}
        {outline && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <button onClick={resetWorkflow} className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-ink">
                <ArrowLeft className="w-4 h-4" /> New outline
              </button>
              {activeProjectId && <div className="text-xs text-zinc-500 font-mono">saved · {activeProjectId.slice(0, 8)}</div>}
            </div>

            {/* Header */}
            <div className="card p-6">
              <div className="flex items-start justify-between gap-3 mb-3">
                <div className="text-xs uppercase tracking-[0.15em] text-brand-700 font-semibold flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5" /> SEO outline {outlineEditing ? '· editing' : 'ready'}
                </div>
                {!outlineEditing ? (
                  <button onClick={() => setOutlineEditing(true)} className="ghost-button text-xs">
                    <Edit3 className="w-3.5 h-3.5" /> Edit
                  </button>
                ) : (
                  <button onClick={saveOutline} disabled={outlineSaving} className="brand-button text-xs px-3 py-2 disabled:opacity-50">
                    {outlineSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                    {outlineSaving ? 'Saving' : 'Save'}
                  </button>
                )}
              </div>
              {outlineEditing ? (
                <>
                  <input
                    type="text"
                    value={outline.metaTitle}
                    onChange={(e) => setOutline({ ...outline, metaTitle: e.target.value })}
                    className="w-full px-3 py-2 text-2xl font-bold text-ink bg-white border border-zinc-200 rounded-lg mb-2 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                  />
                  <textarea
                    value={outline.metaDescription}
                    onChange={(e) => setOutline({ ...outline, metaDescription: e.target.value })}
                    rows={2}
                    className="w-full px-3 py-2 text-sm text-zinc-700 bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                  />
                </>
              ) : (
                <>
                  <h2 className="text-2xl font-bold text-ink mb-2">{outline.metaTitle || outline.topic}</h2>
                  <p className="text-sm text-zinc-600 leading-relaxed">{outline.metaDescription}</p>
                </>
              )}
              <div className="flex items-center gap-3 mt-4 text-xs text-zinc-500 font-mono">
                <span><strong className="text-ink">{outline.sections.length}</strong> sections</span>
                <span>·</span>
                <span><strong className="text-ink">{outline.totalTargetWordCount.toLocaleString()}</strong> target words</span>
              </div>
            </div>

            {/* Sections */}
            <div className="card p-6">
              <div className="flex items-center justify-between mb-4">
                <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 flex items-center gap-1.5">
                  <List className="w-3.5 h-3.5" /> Outline · {outline.sections.length} sections
                </div>
                {outlineEditing && (
                  <button
                    onClick={() => setOutline({ ...outline, sections: [...outline.sections, { heading: 'New section', purpose: '', keyPoints: [''], targetKeywords: [], targetWordCount: 200 }] })}
                    className="ghost-button text-xs"
                  >
                    <Plus className="w-3.5 h-3.5" /> Add section
                  </button>
                )}
              </div>
              <div className="space-y-3">
                {outline.sections.map((s, i) => (
                  <div key={i} className="rounded-xl border border-zinc-200 p-4 bg-white">
                    {outlineEditing ? (
                      <SectionEditor
                        section={s}
                        index={i}
                        total={outline.sections.length}
                        onChange={(updated) => setOutline({ ...outline, sections: outline.sections.map((sec, j) => (j === i ? updated : sec)) })}
                        onRemove={() => setOutline({ ...outline, sections: outline.sections.filter((_, j) => j !== i) })}
                        onMove={(dir) => {
                          const next = [...outline.sections];
                          const target = i + dir;
                          if (target < 0 || target >= next.length) return;
                          [next[i], next[target]] = [next[target], next[i]];
                          setOutline({ ...outline, sections: next });
                        }}
                      />
                    ) : (
                      <>
                        <div className="flex items-center justify-between gap-3 mb-1">
                          <h3 className="text-base font-semibold text-ink">
                            <span className="text-zinc-400 font-mono text-xs mr-2">H2 · {i + 1}</span>
                            {s.heading}
                          </h3>
                          {s.targetWordCount && <span className="text-xs font-mono text-zinc-500">{s.targetWordCount} words</span>}
                        </div>
                        <p className="text-xs text-zinc-500 italic mb-3">{s.purpose}</p>
                        <ul className="space-y-1.5 mb-3">
                          {s.keyPoints.map((k, j) => (
                            <li key={j} className="flex items-start gap-2 text-sm text-zinc-700">
                              <ChevronRight className="w-3.5 h-3.5 text-brand-600 mt-0.5 flex-shrink-0" />
                              <span>{k}</span>
                            </li>
                          ))}
                        </ul>
                        {s.targetKeywords.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-3 border-t border-zinc-100">
                            {s.targetKeywords.map((k) => (
                              <span key={k} className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-600 font-mono">{k}</span>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Generate content */}
            {!generatedContent && !contentLoading && (
              <div className="card p-6 flex flex-col md:flex-row items-start md:items-center gap-4 justify-between bg-gradient-to-br from-brand-50 via-white to-accent-50/30 border-brand-200">
                <div>
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 font-semibold mb-2">
                    <PlayCircle className="w-3.5 h-3.5" /> Step 2 · Write the article
                  </div>
                  <h3 className="text-xl font-bold mb-1 text-ink">Generate the full article from this outline</h3>
                  <p className="text-sm text-zinc-600 max-w-md">
                    Uses {selectedClient ? `${selectedClient.name}'s brand context + ${clientKbCount} KB entries` : 'generic context'} and the human-style guide.
                  </p>
                </div>
                <button onClick={generateContent} className="brand-button flex-shrink-0">
                  Generate content <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {contentLoading && (
              <div className="card p-6 space-y-4">
                <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">Writing the article · live progress</div>
                <ol className="space-y-3">
                  {contentSteps.map((s) => (
                    <li key={s.id} className="step-line">
                      <span className={`absolute left-0 top-1 w-4 h-4 rounded-full flex items-center justify-center ${s.done ? 'bg-brand-500' : 'bg-brand-100'}`}>
                        {s.done ? <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} /> : <CircleDot className="w-2.5 h-2.5 text-brand-600 animate-pulse-glow" />}
                      </span>
                      <div className={`text-sm ${s.done ? 'text-zinc-500' : 'text-ink font-medium'}`}>{s.message}</div>
                    </li>
                  ))}
                  {contentSteps.length === 0 && (
                    <li className="text-sm text-zinc-500 flex items-center gap-2">
                      <Loader2 className="w-4 h-4 text-brand-600 animate-spin" /> Spinning up the writer…
                    </li>
                  )}
                </ol>
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
                <AlertTriangle className="w-4 h-4" /> {error}
              </div>
            )}

            {generatedContent && (
              <div className="card p-6">
                <div className="flex items-start justify-between gap-4 mb-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 mb-2 font-semibold">
                      <FileText className="w-3.5 h-3.5" /> Generated article
                    </div>
                    <div className="text-xs text-zinc-500 font-mono">{generatedWordCount.toLocaleString()} words</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button onClick={copyContent} className="ghost-button">
                      {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                    <button onClick={generateContent} className="ghost-button">
                      <PlayCircle className="w-3.5 h-3.5" /> Regenerate
                    </button>
                  </div>
                </div>
                <div className="max-h-[700px] overflow-y-auto rounded-xl bg-zinc-50 border border-zinc-200 p-5">
                  <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans text-zinc-800">
                    {generatedContent}
                  </pre>
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

async function consumeStream(stream: ReadableStream<Uint8Array>, onEvent: (event: any) => void) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      const line = part.trim();
      if (!line.startsWith('data:')) continue;
      const payload = line.slice(5).trim();
      if (!payload) continue;
      try { onEvent(JSON.parse(payload)); } catch {}
    }
  }
}

function SectionEditor({
  section, index, total, onChange, onRemove, onMove,
}: {
  section: OutlineSection;
  index: number;
  total: number;
  onChange: (s: OutlineSection) => void;
  onRemove: () => void;
  onMove: (dir: -1 | 1) => void;
}) {
  const update = (patch: Partial<OutlineSection>) => onChange({ ...section, ...patch });
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-zinc-400 font-mono text-xs">H2 · {index + 1}</span>
        <input
          type="text"
          value={section.heading}
          onChange={(e) => update({ heading: e.target.value })}
          className="flex-1 px-3 py-2 text-base font-semibold text-ink bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
        />
        <button onClick={() => onMove(-1)} disabled={index === 0} className="text-zinc-400 hover:text-ink disabled:opacity-30 p-1">
          <MoveUp className="w-4 h-4" />
        </button>
        <button onClick={() => onMove(1)} disabled={index === total - 1} className="text-zinc-400 hover:text-ink disabled:opacity-30 p-1">
          <MoveDown className="w-4 h-4" />
        </button>
        <button onClick={onRemove} className="text-zinc-400 hover:text-rose-600 p-1">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <input
        type="text"
        value={section.purpose}
        onChange={(e) => update({ purpose: e.target.value })}
        placeholder="Purpose"
        className="w-full px-3 py-2 text-sm text-zinc-700 italic bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
      />
      <div>
        <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">Key points</div>
        <div className="space-y-1.5">
          {section.keyPoints.map((kp, i) => (
            <div key={i} className="flex items-center gap-2">
              <ChevronRight className="w-3.5 h-3.5 text-brand-600 flex-shrink-0" />
              <input
                type="text"
                value={kp}
                onChange={(e) => {
                  const next = [...section.keyPoints];
                  next[i] = e.target.value;
                  update({ keyPoints: next });
                }}
                className="flex-1 px-3 py-1.5 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
              />
              <button
                onClick={() => update({ keyPoints: section.keyPoints.filter((_, j) => j !== i) })}
                className="text-zinc-400 hover:text-rose-600 p-1"
              >
                <XCircle className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
        <button onClick={() => update({ keyPoints: [...section.keyPoints, ''] })} className="text-xs text-brand-600 hover:text-brand-700 mt-2 inline-flex items-center gap-1">
          <Plus className="w-3 h-3" /> Add key point
        </button>
      </div>
      <div className="grid sm:grid-cols-[1fr_auto] gap-2 pt-2 border-t border-zinc-100">
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Target keywords</div>
          <input
            type="text"
            value={section.targetKeywords.join(', ')}
            onChange={(e) => update({ targetKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
            className="w-full px-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
          />
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Words</div>
          <input
            type="number"
            value={section.targetWordCount || 200}
            onChange={(e) => update({ targetWordCount: parseInt(e.target.value, 10) || 0 })}
            className="w-20 px-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
          />
        </div>
      </div>
    </div>
  );
}
