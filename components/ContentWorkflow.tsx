'use client';

import { useState, useEffect } from 'react';
import type { ContentOutline, OutlineSection, ContentProject } from '@/lib/supabase';
import {
  ArrowRight, ArrowLeft, Loader2, AlertTriangle, FileText, PlayCircle,
  Check, CircleDot, ClipboardCopy, Edit3, Save, List, Plus, Trash2,
  MoveUp, MoveDown, XCircle, ChevronRight, X,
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

export interface ContentWorkflowProps {
  clientId: string;
  kbCount?: number;
  initialProjectId?: string;
  onClose?: () => void;
  onProjectChanged?: () => void;
}

export function ContentWorkflow({ clientId, kbCount = 0, initialProjectId, onClose, onProjectChanged }: ContentWorkflowProps) {
  const [topic, setTopic] = useState('');
  const [primaryKw, setPrimaryKw] = useState('');
  const [secondaryKw, setSecondaryKw] = useState('');
  const [country, setCountry] = useState('us');
  const [userIntent, setUserIntent] = useState('');
  const [targetWordsMin, setTargetWordsMin] = useState('');
  const [targetWordsMax, setTargetWordsMax] = useState('');
  const [copiedMeta, setCopiedMeta] = useState<'title' | 'desc' | null>(null);

  const [outlineLoading, setOutlineLoading] = useState(false);
  const [outlineSteps, setOutlineSteps] = useState<StreamStep[]>([]);
  const [outline, setOutline] = useState<ContentOutline | null>(null);
  const [activeProjectId, setActiveProjectId] = useState(initialProjectId || '');
  const [outlineEditing, setOutlineEditing] = useState(false);
  const [outlineSaving, setOutlineSaving] = useState(false);

  const [contentLoading, setContentLoading] = useState(false);
  const [contentSteps, setContentSteps] = useState<StreamStep[]>([]);
  const [generatedContent, setGeneratedContent] = useState('');
  const [generatedWordCount, setGeneratedWordCount] = useState(0);
  const [copied, setCopied] = useState(false);

  const [error, setError] = useState('');

  // Load existing project if initialProjectId was provided
  useEffect(() => {
    if (!initialProjectId) return;
    fetch(`/api/content/projects/${initialProjectId}`)
      .then(r => r.json())
      .then(j => {
        if (j.project) {
          const p: ContentProject = j.project;
          setOutline(p.outline);
          setTopic(p.topic);
          setPrimaryKw((p.primary_keywords || []).join(', '));
          setSecondaryKw((p.secondary_keywords || []).join(', '));
          setCountry(p.country || 'us');
          setUserIntent(p.user_intent || '');
          setTargetWordsMin(p.target_words_min ? String(p.target_words_min) : '');
          setTargetWordsMax(p.target_words_max ? String(p.target_words_max) : '');
          setActiveProjectId(p.id);
          setGeneratedContent(p.generated_content || '');
          setGeneratedWordCount(
            p.generated_content ? p.generated_content.trim().split(/\s+/).filter(Boolean).length : 0
          );
        }
      })
      .catch(() => {});
  }, [initialProjectId]);

  const generateOutline = async () => {
    if (!topic.trim()) return setError('Topic is required');
    setError('');
    setOutlineLoading(true);
    setOutline(null);
    setOutlineSteps([]);
    setGeneratedContent('');
    setActiveProjectId('');

    const minN = parseInt(targetWordsMin, 10);
    const maxN = parseInt(targetWordsMax, 10);
    const body = {
      topic,
      primaryKeywords: primaryKw.split(',').map((s) => s.trim()).filter(Boolean),
      secondaryKeywords: secondaryKw.split(',').map((s) => s.trim()).filter(Boolean),
      country,
      clientId,
      userIntent: userIntent.trim() || undefined,
      targetWordsMin: Number.isFinite(minN) && minN > 0 ? minN : undefined,
      targetWordsMax: Number.isFinite(maxN) && maxN > 0 ? maxN : undefined,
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
            onProjectChanged?.();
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
      onProjectChanged?.();
    } finally {
      setOutlineSaving(false);
    }
  };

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
            onProjectChanged?.();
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

  const copyMeta = async (which: 'title' | 'desc', text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedMeta(which);
    setTimeout(() => setCopiedMeta(null), 1800);
  };

  return (
    <div className="space-y-4">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        {onClose ? (
          <button onClick={onClose} className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-ink">
            <ArrowLeft className="w-4 h-4" /> Back to suggestions
          </button>
        ) : <span />}
        {activeProjectId && <div className="text-xs text-zinc-500 font-mono">saved · {activeProjectId.slice(0, 8)}</div>}
      </div>

      {/* Step 1: form */}
      {!outline && !outlineLoading && (
        <div className="card p-6 space-y-5">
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
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-zinc-800 mb-2">
                Primary keywords <span className="text-zinc-400">· comma-separated</span>
              </label>
              <input type="text" value={primaryKw} onChange={(e) => setPrimaryKw(e.target.value)} placeholder="running shoes for beginners" className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
            </div>
            <div>
              <label className="block text-sm font-medium text-zinc-800 mb-2">Secondary keywords</label>
              <input type="text" value={secondaryKw} onChange={(e) => setSecondaryKw(e.target.value)} placeholder="cushioned shoes, stability shoes" className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-800 mb-2">
              Direction <span className="text-zinc-400">· optional, how should this article read?</span>
            </label>
            <textarea
              value={userIntent}
              onChange={(e) => setUserIntent(e.target.value)}
              rows={3}
              placeholder="e.g. Beginner-friendly tone, lots of practical examples, no jargon. Lean towards comparing the top 3 options. Keep it under 1,500 words."
              className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 resize-none"
            />
            <div className="text-xs text-zinc-500 mt-1.5">
              Leave blank to let the agent decide based on competitors + brand context.
            </div>
          </div>
          <div>
            <label className="block text-sm font-medium text-zinc-800 mb-2">
              Target word count <span className="text-zinc-400">· optional, the writer will stay inside this range</span>
            </label>
            <div className="flex items-center gap-2">
              <div className="flex-1">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Min</div>
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={targetWordsMin}
                  onChange={(e) => setTargetWordsMin(e.target.value)}
                  placeholder="1500"
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                />
              </div>
              <span className="text-zinc-400 pt-6">to</span>
              <div className="flex-1">
                <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Max</div>
                <input
                  type="number"
                  min={100}
                  step={100}
                  value={targetWordsMax}
                  onChange={(e) => setTargetWordsMax(e.target.value)}
                  placeholder="2500"
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
                />
              </div>
              <span className="text-xs text-zinc-500 pt-6 whitespace-nowrap">words</span>
            </div>
            <div className="text-xs text-zinc-500 mt-1.5">
              Set just one to anchor the other (±30%). Leave both blank to let the agent decide.
            </div>
          </div>
          <div className="text-xs text-zinc-500">
            Using <strong className="text-ink">{kbCount}</strong> KB {kbCount === 1 ? 'entry' : 'entries'} for this client as context.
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
                <Loader2 className="w-4 h-4 text-brand-600 animate-spin" /> Spinning up…
              </li>
            )}
          </ol>
        </div>
      )}

      {/* Outline view */}
      {outline && (
        <>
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
                <input type="text" value={outline.metaTitle} onChange={(e) => setOutline({ ...outline, metaTitle: e.target.value })} className="w-full px-3 py-2 text-2xl font-bold text-ink bg-white border border-zinc-200 rounded-lg mb-2 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
                <textarea value={outline.metaDescription} onChange={(e) => setOutline({ ...outline, metaDescription: e.target.value })} rows={2} className="w-full px-3 py-2 text-sm text-zinc-700 bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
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

          <div className="card p-6">
            <div className="flex items-center justify-between mb-4">
              <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 flex items-center gap-1.5">
                <List className="w-3.5 h-3.5" /> Outline · {outline.sections.length} sections
              </div>
              {outlineEditing && (
                <button onClick={() => setOutline({ ...outline, sections: [...outline.sections, { heading: 'New section', purpose: '', keyPoints: [''], targetKeywords: [], targetWordCount: 200 }] })} className="ghost-button text-xs">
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

          {!generatedContent && !contentLoading && (
            <div className="card p-6 flex flex-col md:flex-row items-start md:items-center gap-4 justify-between bg-gradient-to-br from-brand-50 via-white to-accent-50/30 border-brand-200">
              <div>
                <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 font-semibold mb-2">
                  <PlayCircle className="w-3.5 h-3.5" /> Step 2 · Write the article
                </div>
                <h3 className="text-xl font-bold mb-1 text-ink">Generate full article from this outline</h3>
                <p className="text-sm text-zinc-600 max-w-md">
                  Uses brand context + {kbCount} KB {kbCount === 1 ? 'entry' : 'entries'} and the human-style guide.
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
            <>
              {/* Meta widget — title + description with copy buttons */}
              {outline && (outline.metaTitle || outline.metaDescription) && (
                <div className="card p-6 bg-gradient-to-br from-brand-50/40 via-white to-white border-brand-200">
                  <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 font-semibold mb-4">
                    <FileText className="w-3.5 h-3.5" /> SEO meta tags
                  </div>
                  <div className="space-y-4">
                    <div className="rounded-xl border border-zinc-200 bg-white p-4">
                      <div className="flex items-center justify-between gap-3 mb-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Meta title</div>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-mono ${
                            outline.metaTitle.length > 60 ? 'text-rose-600' :
                            outline.metaTitle.length < 30 ? 'text-amber-600' : 'text-emerald-600'
                          }`}>
                            {outline.metaTitle.length}/60 chars
                          </span>
                          <button
                            onClick={() => copyMeta('title', outline.metaTitle)}
                            className="text-zinc-400 hover:text-brand-600 p-1 -m-1 transition-colors"
                            title="Copy meta title"
                          >
                            {copiedMeta === 'title' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="text-base font-semibold text-ink leading-snug break-words">{outline.metaTitle}</div>
                    </div>
                    <div className="rounded-xl border border-zinc-200 bg-white p-4">
                      <div className="flex items-center justify-between gap-3 mb-1.5">
                        <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Meta description</div>
                        <div className="flex items-center gap-2">
                          <span className={`text-[10px] font-mono ${
                            outline.metaDescription.length > 160 ? 'text-rose-600' :
                            outline.metaDescription.length < 120 ? 'text-amber-600' : 'text-emerald-600'
                          }`}>
                            {outline.metaDescription.length}/160 chars
                          </span>
                          <button
                            onClick={() => copyMeta('desc', outline.metaDescription)}
                            className="text-zinc-400 hover:text-brand-600 p-1 -m-1 transition-colors"
                            title="Copy meta description"
                          >
                            {copiedMeta === 'desc' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </div>
                      <div className="text-sm text-zinc-700 leading-relaxed break-words">{outline.metaDescription}</div>
                    </div>
                    {/* Google-style search preview */}
                    <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold mb-2">Google preview</div>
                      <div className="bg-white border border-zinc-200 rounded-lg p-3">
                        <div className="text-xs text-zinc-500 truncate">your-site.com › blog</div>
                        <div className="text-base text-blue-700 hover:underline cursor-default leading-snug mt-0.5 break-words">{outline.metaTitle}</div>
                        <div className="text-xs text-zinc-600 leading-relaxed mt-1 line-clamp-2">{outline.metaDescription}</div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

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
                  <pre className="whitespace-pre-wrap break-words text-sm leading-relaxed font-sans text-zinc-800">
                    {generatedContent}
                  </pre>
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}

async function consumeStream(stream: ReadableStream<Uint8Array>, onEvent: (e: any) => void) {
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
        <input type="text" value={section.heading} onChange={(e) => update({ heading: e.target.value })} className="flex-1 px-3 py-2 text-base font-semibold text-ink bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
        <button onClick={() => onMove(-1)} disabled={index === 0} className="text-zinc-400 hover:text-ink disabled:opacity-30 p-1"><MoveUp className="w-4 h-4" /></button>
        <button onClick={() => onMove(1)} disabled={index === total - 1} className="text-zinc-400 hover:text-ink disabled:opacity-30 p-1"><MoveDown className="w-4 h-4" /></button>
        <button onClick={onRemove} className="text-zinc-400 hover:text-rose-600 p-1"><Trash2 className="w-4 h-4" /></button>
      </div>
      <input type="text" value={section.purpose} onChange={(e) => update({ purpose: e.target.value })} placeholder="Purpose" className="w-full px-3 py-2 text-sm text-zinc-700 italic bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
      <div>
        <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1.5">Key points</div>
        <div className="space-y-1.5">
          {section.keyPoints.map((kp, i) => (
            <div key={i} className="flex items-center gap-2">
              <ChevronRight className="w-3.5 h-3.5 text-brand-600 flex-shrink-0" />
              <input type="text" value={kp} onChange={(e) => { const next = [...section.keyPoints]; next[i] = e.target.value; update({ keyPoints: next }); }} className="flex-1 px-3 py-1.5 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
              <button onClick={() => update({ keyPoints: section.keyPoints.filter((_, j) => j !== i) })} className="text-zinc-400 hover:text-rose-600 p-1"><XCircle className="w-3.5 h-3.5" /></button>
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
          <input type="text" value={section.targetKeywords.join(', ')} onChange={(e) => update({ targetKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} className="w-full px-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Words</div>
          <input type="number" value={section.targetWordCount || 200} onChange={(e) => update({ targetWordCount: parseInt(e.target.value, 10) || 0 })} className="w-20 px-3 py-1.5 text-xs bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15" />
        </div>
      </div>
    </div>
  );
}
