'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Header } from '@/components/Header';
import {
 AnalysisResult,
 AnalysisScores,
 CompetitorSummary,
 RecommendedChange,
 RewriteResult,
 UniqueElement,
} from '@/lib/types';
import type { InformationGainResult } from '@/lib/agents/information-gain';
import type { Client, ContentOutline, ContentProject, KnowledgeBaseEntry, OutlineSection } from '@/lib/supabase';
import type { CompetitorKeywords } from '@/lib/agents/competitor-keywords';
import { Radar } from 'react-chartjs-2';
import {
 Chart as ChartJS,
 RadialLinearScale,
 PointElement,
 LineElement,
 Filler,
 Tooltip,
 Legend,
} from 'chart.js';
import {
 ArrowLeft,
 ArrowRight,
 Check,
 ClipboardCopy,
 Globe,
 Link2,
 Loader2,
 Sparkles,
 Target,
 TrendingUp,
 AlertTriangle,
 Star,
 ChevronRight,
 Wand2,
 CircleDot,
 Gem,
 ShieldAlert,
 XCircle,
 FileText,
 Search,
 Building2,
 Plus,
 List,
 Edit3,
 Save,
 Trash2,
 MoveUp,
 MoveDown,
 PlayCircle,
} from 'lucide-react';

ChartJS.register(RadialLinearScale, PointElement, LineElement, Filler, Tooltip, Legend);

const REWRITE_ENABLED = false;

type ScoreKey = keyof AnalysisScores;

const COUNTRIES: { code: string; name: string; flag?: string }[] = [
 { code: 'us', name: 'United States', flag: '🇺🇸' },
 { code: 'in', name: 'India', flag: '🇮🇳' },
 { code: 'gb', name: 'United Kingdom', flag: '🇬🇧' },
 { code: 'ca', name: 'Canada', flag: '🇨🇦' },
 { code: 'au', name: 'Australia', flag: '🇦🇺' },
 { code: 'nz', name: 'New Zealand', flag: '🇳🇿' },
 { code: 'ie', name: 'Ireland', flag: '🇮🇪' },
 { code: 'za', name: 'South Africa', flag: '🇿🇦' },
 { code: 'sg', name: 'Singapore', flag: '🇸🇬' },
 { code: 'ae', name: 'UAE', flag: '🇦🇪' },
 { code: 'de', name: 'Germany', flag: '🇩🇪' },
 { code: 'fr', name: 'France', flag: '🇫🇷' },
 { code: 'es', name: 'Spain', flag: '🇪🇸' },
 { code: 'it', name: 'Italy', flag: '🇮🇹' },
 { code: 'nl', name: 'Netherlands', flag: '🇳🇱' },
 { code: 'br', name: 'Brazil', flag: '🇧🇷' },
 { code: 'mx', name: 'Mexico', flag: '🇲🇽' },
 { code: 'jp', name: 'Japan', flag: '🇯🇵' },
 { code: '', name: 'Worldwide (no filter)' },
];

const SCORE_META: Array<{ key: ScoreKey; label: string; desc: string }> = [
 { key: 'informationGain', label: 'Information Gain', desc: 'Unique value vs competitors' },
 { key: 'keywordPlacement', label: 'Keyword Placement', desc: 'Strategic distribution' },
 { key: 'humanization', label: 'Humanization', desc: 'Natural voice' },
 { key: 'contentDepth', label: 'Content Depth', desc: 'Topic comprehensiveness' },
 { key: 'readability', label: 'Readability', desc: 'Clarity and flow' },
 { key: 'seoOptimization', label: 'SEO Optimization', desc: 'Structure & headings' },
];

const scoreTone = (score: number) => {
 if (score >= 80) return { text: 'text-brand-600', bar: 'from-brand-500 to-brand-600' };
 if (score >= 60) return { text: 'text-amber-600', bar: 'from-amber-400 to-amber-500' };
 if (score >= 40) return { text: 'text-orange-600', bar: 'from-orange-400 to-orange-500' };
 return { text: 'text-rose-600', bar: 'from-rose-400 to-rose-500' };
};

const scoreLabel = (s: number) => (s >= 80 ? 'Excellent' : s >= 60 ? 'Good' : s >= 40 ? 'Fair' : 'Needs work');

const priorityTone = (p: string) => {
 if (p === 'high') return 'border-rose-200 text-rose-700 bg-rose-50';
 if (p === 'medium') return 'border-amber-200 text-amber-700 bg-amber-50';
 return 'border-sky-200 text-sky-700 bg-sky-50';
};

function AnimatedNumber({ value, duration = 700 }: { value: number; duration?: number }) {
 const [display, setDisplay] = useState(value);
 const prev = useRef(value);
 useEffect(() => {
 const start = performance.now();
 const from = prev.current;
 const to = value;
 if (from === to) return;
 let raf = 0;
 const step = (t: number) => {
 const k = Math.min(1, (t - start) / duration);
 const eased = 1 - Math.pow(1 - k, 3);
 setDisplay(Math.round(from + (to - from) * eased));
 if (k < 1) raf = requestAnimationFrame(step);
 else prev.current = to;
 };
 raf = requestAnimationFrame(step);
 return () => cancelAnimationFrame(raf);
 }, [value, duration]);
 return <>{display}</>;
}

type StreamStep = { id: string; message: string; done: boolean };

type ProgressiveResult = {
 scores: Partial<AnalysisScores>;
 uniqueElements?: UniqueElement[];
 missingTopics?: string[];
 recommendations?: string[];
 recommendedChanges?: RecommendedChange[];
 overallSummary?: string;
 informationGainDetail?: InformationGainResult;
 competitors?: CompetitorSummary[];
 yourWordCount?: number;
 competitorAvgWordCount?: number;
};

export default function Home() {
 const [topic, setTopic] = useState('');
 const [content, setContent] = useState('');
 const [contentUrl, setContentUrl] = useState('');
 const [country, setCountry] = useState('us');
 const [inputMode, setInputMode] = useState<'paste' | 'url'>('paste');
 const [loading, setLoading] = useState(false);
 const [result, setResult] = useState<AnalysisResult | null>(null);
 const [partial, setPartial] = useState<ProgressiveResult>({ scores: {} });
 const [steps, setSteps] = useState<StreamStep[]>([]);
 const [error, setError] = useState('');
 const [activeTab, setActiveTab] = useState<'edge' | 'changes' | 'unique' | 'missing' | 'competitors'>('edge');
 const [rewrite, setRewrite] = useState<RewriteResult | null>(null);
 const [rewriteLoading, setRewriteLoading] = useState(false);
 const [rewriteError, setRewriteError] = useState('');
 const [rewriteSteps, setRewriteSteps] = useState<StreamStep[]>([]);
 const [rewritePreview, setRewritePreview] = useState<string>('');
 const [copied, setCopied] = useState(false);

 // ----- Content Creation mode state -----
 // Content-creation mode lives at /clients now. This page is Info Gain only.
 const [appMode] = useState<'analysis' | 'content'>('analysis');
 const [clients, setClients] = useState<Client[]>([]);
 const [selectedClientId, setSelectedClientId] = useState<string>('');
 const [newClientName, setNewClientName] = useState('');
 const [newClientDomain, setNewClientDomain] = useState('');
 const [addingClient, setAddingClient] = useState(false);
 const [clientError, setClientError] = useState('');
 const [showAddClient, setShowAddClient] = useState(false);

 const [contentTopic, setContentTopic] = useState('');
 const [contentPrimaryKw, setContentPrimaryKw] = useState('');
 const [contentSecondaryKw, setContentSecondaryKw] = useState('');
 const [contentCountry, setContentCountry] = useState('us');
 const [contentLoading, setContentLoading] = useState(false);
 const [contentSteps, setContentSteps] = useState<StreamStep[]>([]);
 const [contentError, setContentError] = useState('');
 const [outline, setOutline] = useState<ContentOutline | null>(null);
 const [competitorKw, setCompetitorKw] = useState<CompetitorKeywords | null>(null);
 const [contentCompetitors, setContentCompetitors] = useState<{ url: string; title: string; snippet: string }[]>([]);
 const [projects, setProjects] = useState<ContentProject[]>([]);
 const [activeProjectId, setActiveProjectId] = useState<string>('');
 const [outlineEditing, setOutlineEditing] = useState(false);
 const [outlineSaving, setOutlineSaving] = useState(false);
 const [generateLoading, setGenerateLoading] = useState(false);
 const [generateSteps, setGenerateSteps] = useState<StreamStep[]>([]);
 const [generateError, setGenerateError] = useState('');
 const [generatedContent, setGeneratedContent] = useState<string>('');
 const [generatedWordCount, setGeneratedWordCount] = useState<number>(0);
 const [contentCopied, setContentCopied] = useState(false);

 // Load projects whenever a client is selected
 useEffect(() => {
   if (appMode !== 'content') return;
   if (!selectedClientId) {
     setProjects([]);
     return;
   }
   fetch(`/api/content/projects?clientId=${selectedClientId}`)
     .then((r) => r.json())
     .then((j) => setProjects(j.projects || []))
     .catch(() => {});
 }, [appMode, selectedClientId]);

 const refreshProjects = async () => {
   if (!selectedClientId) return;
   try {
     const r = await fetch(`/api/content/projects?clientId=${selectedClientId}`);
     const j = await r.json();
     setProjects(j.projects || []);
   } catch {}
 };

 const loadProject = async (id: string) => {
   try {
     const r = await fetch(`/api/content/projects/${id}`);
     const j = await r.json();
     if (j.project) {
       const proj: ContentProject = j.project;
       setOutline(proj.outline);
       setContentTopic(proj.topic);
       setContentPrimaryKw((proj.primary_keywords || []).join(', '));
       setContentSecondaryKw((proj.secondary_keywords || []).join(', '));
       setContentCountry(proj.country || 'us');
       setActiveProjectId(proj.id);
       setContentSteps([]);
       setContentError('');
       setGeneratedContent(proj.generated_content || '');
       setGeneratedWordCount(
         proj.generated_content ? proj.generated_content.trim().split(/\s+/).filter(Boolean).length : 0
       );
       setGenerateSteps([]);
       setGenerateError('');
       setOutlineEditing(false);
     }
   } catch (e) {
     setContentError(e instanceof Error ? e.message : 'Could not load project');
   }
 };

 const deleteProject = async (id: string) => {
   if (!confirm('Delete this project? This cannot be undone.')) return;
   try {
     await fetch(`/api/content/projects/${id}`, { method: 'DELETE' });
     setProjects((prev) => prev.filter((p) => p.id !== id));
     if (activeProjectId === id) {
       setOutline(null);
       setActiveProjectId('');
       setGeneratedContent('');
     }
   } catch {}
 };

 const updateOutline = (updater: (o: ContentOutline) => ContentOutline) => {
   setOutline((prev) => (prev ? updater(prev) : prev));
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
     void refreshProjects();
   } catch (e) {
     setContentError(e instanceof Error ? e.message : 'Failed to save outline');
   } finally {
     setOutlineSaving(false);
   }
 };

 const handleGenerate = async () => {
   if (!activeProjectId) {
     setGenerateError('No project to generate from. Generate an outline first.');
     return;
   }
   if (outlineEditing) {
     await saveOutline();
   }
   setGenerateLoading(true);
   setGenerateError('');
   setGeneratedContent('');
   setGeneratedWordCount(0);
   setGenerateSteps([]);
   try {
     const response = await fetch(`/api/content/projects/${activeProjectId}/generate`, {
       method: 'POST',
       headers: { Accept: 'text/event-stream' },
     });
     if (!response.ok || !response.body) {
       let msg = 'Generation failed';
       try {
         const e = await response.json();
         msg = e.error || msg;
       } catch {}
       throw new Error(msg);
     }
     const reader = response.body.getReader();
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
         try {
           const event = JSON.parse(payload);
           switch (event.type) {
             case 'log': {
               const id = event.step as string;
               setGenerateSteps((prev) => {
                 const exists = prev.find((s) => s.id === id);
                 const marked = prev.map((s) => ({ ...s, done: true }));
                 if (exists) return marked;
                 return [...marked, { id, message: event.message as string, done: false }];
               });
               break;
             }
             case 'done':
               setGenerateSteps((prev) => prev.map((s) => ({ ...s, done: true })));
               setGeneratedContent(event.data.generatedContent || '');
               setGeneratedWordCount(event.data.wordCount || 0);
               void refreshProjects();
               break;
             case 'error':
               setGenerateError(event.message);
               break;
           }
         } catch {}
       }
     }
   } catch (err) {
     setGenerateError(err instanceof Error ? err.message : 'Generation failed');
   } finally {
     setGenerateLoading(false);
   }
 };

 const copyGeneratedContent = async () => {
   if (!generatedContent) return;
   await navigator.clipboard.writeText(generatedContent);
   setContentCopied(true);
   setTimeout(() => setContentCopied(false), 2000);
 };

 useEffect(() => {
   if (appMode !== 'content') return;
   if (clients.length > 0) return;
   fetch('/api/clients')
     .then((r) => r.json())
     .then((j) => {
       if (j.clients) setClients(j.clients);
       if (j.error) setClientError(j.error);
     })
     .catch((e) => setClientError(String(e)));
 }, [appMode, clients.length]);

 const handleAddClient = async () => {
   const name = newClientName.trim();
   const domain = newClientDomain.trim();
   if (!name || !domain) {
     setClientError('Name and domain are required');
     return;
   }
   setAddingClient(true);
   setClientError('');
   try {
     const r = await fetch('/api/clients', {
       method: 'POST',
       headers: { 'Content-Type': 'application/json' },
       body: JSON.stringify({ name, domain }),
     });
     const j = await r.json();
     if (!r.ok) throw new Error(j.error || 'Failed to add client');
     setClients((prev) => [j.client, ...prev]);
     setSelectedClientId(j.client.id);
     setNewClientName('');
     setNewClientDomain('');
     setShowAddClient(false);
   } catch (e) {
     setClientError(e instanceof Error ? e.message : 'Failed to add client');
   } finally {
     setAddingClient(false);
   }
 };

 const handleGenerateOutline = async () => {
   if (!contentTopic.trim()) {
     setContentError('Please enter a topic');
     return;
   }
   setContentLoading(true);
   setContentError('');
   setOutline(null);
   setCompetitorKw(null);
   setContentCompetitors([]);
   setContentSteps([]);

   const body = {
     topic: contentTopic,
     primaryKeywords: contentPrimaryKw.split(',').map((s) => s.trim()).filter(Boolean),
     secondaryKeywords: contentSecondaryKw.split(',').map((s) => s.trim()).filter(Boolean),
     country: contentCountry,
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
       try {
         const e = await response.json();
         msg = e.error || msg;
       } catch {}
       throw new Error(msg);
     }
     const reader = response.body.getReader();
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
         try {
           const event = JSON.parse(payload);
           handleContentEvent(event);
         } catch {}
       }
     }
   } catch (err) {
     setContentError(err instanceof Error ? err.message : 'Outline generation failed');
   } finally {
     setContentLoading(false);
   }
 };

 const handleContentEvent = (event: { type: string; [k: string]: any }) => {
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
     case 'competitors':
       setContentCompetitors(event.data);
       break;
     case 'competitorKeywords':
       setCompetitorKw(event.data);
       break;
     case 'done':
       setContentSteps((prev) => prev.map((s) => ({ ...s, done: true })));
       setOutline(event.data.outline);
       if (event.data.project?.id) setActiveProjectId(event.data.project.id);
       void refreshProjects();
       break;
     case 'error':
       setContentError(event.message);
       break;
   }
 };

 const handleAnalyze = async () => {
 if (!topic.trim()) return setError('Please provide a topic');
 if (inputMode === 'paste' && !content.trim()) return setError('Please paste some content');
 if (inputMode === 'url' && !contentUrl.trim()) return setError('Please enter a URL');

 setLoading(true);
 setError('');
 setResult(null);
 setRewrite(null);
 setPartial({ scores: {} });
 setSteps([]);

 try {
 const body: Record<string, string> = { topic, country };
 if (inputMode === 'paste') body.content = content;
 else body.contentUrl = contentUrl;

 const response = await fetch('/api/analyze', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
 body: JSON.stringify(body),
 });

 if (!response.ok || !response.body) {
 let msg = 'Analysis failed';
 try {
 const e = await response.json();
 msg = e.error || msg;
 } catch {}
 throw new Error(msg);
 }

 const reader = response.body.getReader();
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
 try {
 const event = JSON.parse(payload);
 handleStreamEvent(event);
 } catch {
 // ignore malformed line
 }
 }
 }
 } catch (err) {
 setError(err instanceof Error ? err.message : 'Something went wrong');
 } finally {
 setLoading(false);
 }
 };

 const handleStreamEvent = (event: { type: string; [k: string]: any }) => {
 switch (event.type) {
 case 'log': {
 const id = event.step as string;
 setSteps((prev) => {
 const existing = prev.find((s) => s.id === id);
 const marked = prev.map((s) => ({ ...s, done: true }));
 if (existing) return marked;
 return [...marked, { id, message: event.message as string, done: false }];
 });
 break;
 }
 case 'userContent':
 setPartial((p) => ({ ...p, yourWordCount: event.wordCount }));
 break;
 case 'competitors':
 setPartial((p) => ({
 ...p,
 competitors: event.data,
 competitorAvgWordCount: event.avgWordCount,
 }));
 break;
 case 'score':
 setPartial((p) => ({ ...p, scores: { ...p.scores, [event.key]: event.value } }));
 break;
 case 'insight':
 setPartial((p) => ({ ...p, [event.key]: event.value }));
 break;
 case 'done':
 setSteps((prev) => prev.map((s) => ({ ...s, done: true })));
 setResult(event.data);
 break;
 case 'error':
 setError(event.message);
 break;
 }
 };

 const handleRewrite = async () => {
 if (!result) return;
 setRewriteLoading(true);
 setRewriteError('');
 setRewrite(null);
 setRewriteSteps([]);
 setRewritePreview('');
 try {
 const body: Record<string, unknown> = { topic, insights: result.insights };
 if (inputMode === 'paste') body.content = content;
 else body.contentUrl = contentUrl;

 const response = await fetch('/api/rewrite', {
 method: 'POST',
 headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
 body: JSON.stringify(body),
 });

 if (!response.ok || !response.body) {
 let msg = 'Rewrite failed';
 try {
 const e = await response.json();
 msg = e.error || msg;
 } catch {}
 throw new Error(msg);
 }

 const reader = response.body.getReader();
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
 try {
 const event = JSON.parse(payload);
 handleRewriteEvent(event);
 } catch {
 // ignore
 }
 }
 }
 } catch (err) {
 setRewriteError(err instanceof Error ? err.message : 'Rewrite failed');
 } finally {
 setRewriteLoading(false);
 }
 };

 const handleRewriteEvent = (event: { type: string; [k: string]: any }) => {
 switch (event.type) {
 case 'log': {
 const id = event.step as string;
 setRewriteSteps((prev) => {
 const exists = prev.find((s) => s.id === id);
 const marked = prev.map((s) => ({ ...s, done: true }));
 if (exists) return marked;
 return [...marked, { id, message: event.message as string, done: false }];
 });
 break;
 }
 case 'content':
 if (event.data?.rewrittenContent) {
 setRewritePreview(event.data.rewrittenContent);
 }
 break;
 case 'done':
 setRewriteSteps((prev) => prev.map((s) => ({ ...s, done: true })));
 setRewrite(event.data);
 break;
 case 'error':
 setRewriteError(event.message);
 break;
 default:
 break;
 }
 };

 const copyRewrite = async () => {
 if (!rewrite) return;
 await navigator.clipboard.writeText(rewrite.rewrittenContent);
 setCopied(true);
 setTimeout(() => setCopied(false), 2000);
 };

 const finalResultActive = result !== null;
 const partialActive = loading || finalResultActive;

 const dashboardScores: AnalysisScores | null = useMemo(() => {
 if (result) return result.scores;
 const allKeys: ScoreKey[] = [
 'informationGain',
 'keywordPlacement',
 'humanization',
 'contentDepth',
 'readability',
 'seoOptimization',
 ];
 const filled = allKeys.every((k) => typeof partial.scores[k] === 'number');
 if (filled) return partial.scores as AnalysisScores;
 return null;
 }, [result, partial.scores]);

 const overallScore = useMemo(() => {
 if (!dashboardScores) return 0;
 const s = dashboardScores;
 return Math.round(
 (s.informationGain + s.keywordPlacement + s.humanization + s.contentDepth + s.readability + s.seoOptimization) / 6
 );
 }, [dashboardScores]);

 const radarData = dashboardScores
 ? {
 labels: ['Info Gain', 'Keywords', 'Human', 'Depth', 'Readable', 'SEO'],
 datasets: [
 {
 label: 'Score',
 data: [
 dashboardScores.informationGain,
 dashboardScores.keywordPlacement,
 dashboardScores.humanization,
 dashboardScores.contentDepth,
 dashboardScores.readability,
 dashboardScores.seoOptimization,
 ],
 backgroundColor: 'rgba(15, 140, 112, 0.12)',
 borderColor: 'rgba(15, 140, 112, 0.9)',
 borderWidth: 1.5,
 pointBackgroundColor: 'rgba(15, 140, 112, 1)',
 pointBorderColor: '#fff',
 pointRadius: 4,
 pointHoverRadius: 6,
 },
 ],
 }
 : null;

 const radarOptions = {
 responsive: true,
 maintainAspectRatio: false,
 scales: {
 r: {
 min: 0,
 max: 100,
 ticks: { stepSize: 25, color: 'rgba(82, 82, 91, 0.5)', backdropColor: 'transparent', font: { size: 10 } },
 grid: { color: 'rgba(15, 23, 42, 0.06)' },
 angleLines: { color: 'rgba(15, 23, 42, 0.06)' },
 pointLabels: { font: { size: 11, weight: 600 as const }, color: 'rgba(24, 24, 27, 0.85)' },
 },
 },
 plugins: { legend: { display: false } },
 };

 const uniqueElements = result?.insights.uniqueElements ?? partial.uniqueElements;
 const missingTopics = result?.insights.missingTopics ?? partial.missingTopics;
 const recommendations = result?.insights.recommendations ?? partial.recommendations;
 const recommendedChanges = result?.insights.recommendedChanges ?? partial.recommendedChanges;
 const overallSummary = result?.insights.overallSummary ?? partial.overallSummary;
 const informationGainDetail = result?.informationGainDetail ?? partial.informationGainDetail;
 const anyInsight = uniqueElements || missingTopics || recommendations || recommendedChanges || overallSummary || informationGainDetail;

 return (
 <div className="min-h-screen relative">
 <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />

 <Header />

 <main className="relative max-w-7xl mx-auto px-6 py-12">
 {/* content-mode panel removed — content lives at /clients now */}
 {false && (
 <ContentCreationPanel
 clients={clients}
 selectedClientId={selectedClientId}
 setSelectedClientId={setSelectedClientId}
 showAddClient={showAddClient}
 setShowAddClient={setShowAddClient}
 newClientName={newClientName}
 setNewClientName={setNewClientName}
 newClientDomain={newClientDomain}
 setNewClientDomain={setNewClientDomain}
 addingClient={addingClient}
 clientError={clientError}
 handleAddClient={handleAddClient}
 contentTopic={contentTopic}
 setContentTopic={setContentTopic}
 contentPrimaryKw={contentPrimaryKw}
 setContentPrimaryKw={setContentPrimaryKw}
 contentSecondaryKw={contentSecondaryKw}
 setContentSecondaryKw={setContentSecondaryKw}
 contentCountry={contentCountry}
 setContentCountry={setContentCountry}
 contentLoading={contentLoading}
 contentSteps={contentSteps}
 contentError={contentError}
 outline={outline}
 competitorKw={competitorKw}
 contentCompetitors={contentCompetitors}
 onGenerate={handleGenerateOutline}
 projects={projects}
 activeProjectId={activeProjectId}
 loadProject={loadProject}
 deleteProject={deleteProject}
 onNewOutline={() => {
   setOutline(null);
   setActiveProjectId('');
   setContentSteps([]);
   setGeneratedContent('');
   setGeneratedWordCount(0);
   setGenerateSteps([]);
   setGenerateError('');
   setOutlineEditing(false);
 }}
 outlineEditing={outlineEditing}
 setOutlineEditing={setOutlineEditing}
 outlineSaving={outlineSaving}
 updateOutline={updateOutline}
 saveOutline={saveOutline}
 generateLoading={generateLoading}
 generateSteps={generateSteps}
 generateError={generateError}
 generatedContent={generatedContent}
 generatedWordCount={generatedWordCount}
 contentCopied={contentCopied}
 onGenerateContent={handleGenerate}
 onCopyGenerated={copyGeneratedContent}
 />
 )}

 {appMode === 'analysis' && (
 <>
 {!loading && !result && (
 <section className="animate-fade-in-up">
 <div className="text-center max-w-3xl mx-auto mb-12">
 <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-zinc-200 bg-white text-[11px] uppercase tracking-wider text-zinc-600 mb-6">
 <span className="w-1.5 h-1.5 rounded-full bg-brand-500 animate-pulse-glow" />
 Live competitor analysis
 </div>
 <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mb-4 glow-text">
 Outwrite the top of Google
 </h1>
 <p className="text-zinc-600 text-lg leading-relaxed">
 Paste your article or a URL. We pull the top results from Google, compare your work against them,
 and tell you exactly what to change.
 </p>
 </div>

 <div className="max-w-2xl mx-auto card p-8">
 <div className="space-y-6">
 <div className="grid sm:grid-cols-[1fr_auto] gap-3">
 <div>
 <label className="block text-sm font-medium text-zinc-800 mb-2">
 Topic <span className="text-zinc-400">, what readers search for</span>
 </label>
 <input
 type="text"
 placeholder="best running shoes for beginners"
 value={topic}
 onChange={(e) => setTopic(e.target.value)}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
 />
 </div>
 <div>
 <label className="block text-sm font-medium text-zinc-800 mb-2">
 Country <span className="text-zinc-400">, Google SERP</span>
 </label>
 <select
 value={country}
 onChange={(e) => setCountry(e.target.value)}
 className="w-full sm:w-48 px-3 py-3 bg-white border border-zinc-200 rounded-xl text-zinc-900 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
 >
 {COUNTRIES.map((c) => (
 <option key={c.code} value={c.code}>
 {c.flag ? `${c.flag} ` : ''}{c.name}
 </option>
 ))}
 </select>
 </div>
 </div>

 <div>
 <div className="flex items-center justify-between mb-2">
 <label className="block text-sm font-medium text-zinc-800">Your content</label>
 <span className="text-xs text-zinc-500 font-mono">
 {inputMode === 'paste'
 ? `${content.trim().split(/\s+/).filter(Boolean).length} words`
 : 'fetched from URL'}
 </span>
 </div>

 <div className="inline-flex p-0.5 bg-zinc-100 border border-zinc-200 rounded-lg mb-3">
 <button
 type="button"
 onClick={() => setInputMode('paste')}
 className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
 inputMode === 'paste'
 ? 'bg-white text-zinc-900 shadow-sm'
 : 'text-zinc-500 hover:text-zinc-700'
 }`}
 >
 <ClipboardCopy className="w-3.5 h-3.5" /> Paste
 </button>
 <button
 type="button"
 onClick={() => setInputMode('url')}
 className={`px-3 py-1.5 text-xs font-medium rounded-md transition-all flex items-center gap-1.5 ${
 inputMode === 'url'
 ? 'bg-white text-zinc-900 shadow-sm'
 : 'text-zinc-500 hover:text-zinc-700'
 }`}
 >
 <Link2 className="w-3.5 h-3.5" /> URL
 </button>
 </div>

 {inputMode === 'paste' ? (
 <textarea
 placeholder="Paste your full article here..."
 value={content}
 onChange={(e) => setContent(e.target.value)}
 rows={10}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all resize-y font-mono text-sm"
 />
 ) : (
 <input
 type="url"
 placeholder="https://example.com/your-article"
 value={contentUrl}
 onChange={(e) => setContentUrl(e.target.value)}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
 />
 )}
 </div>

 {error && (
 <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
 <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {error}
 </div>
 )}

 <button onClick={handleAnalyze} className="brand-button w-full py-3.5 group">
 <span>Analyze content</span>
 <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
 </button>
 </div>
 </div>
 </section>
 )}

 {partialActive && (
 <section className="space-y-6 animate-fade-in-up">
 <div className="flex items-center justify-between">
 <button
 onClick={() => {
 setResult(null);
 setRewrite(null);
 setRewriteError('');
 setPartial({ scores: {} });
 setSteps([]);
 }}
 className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-900 transition-colors"
 >
 <ArrowLeft className="w-4 h-4" /> New analysis
 </button>
 {result && (
 <div className="text-xs text-zinc-500 font-mono">
 {result.competitorCount} competitors · {(result.processingTime / 1000).toFixed(1)}s
 </div>
 )}
 </div>

 {/* Live progress stream */}
 {loading && (
 <div className="card p-6">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-4">Live progress</div>
 <ol className="space-y-3">
 {steps.map((s, i) => (
 <li key={s.id} className="step-line">
 <span
 className={`absolute left-0 top-1 w-4 h-4 rounded-full flex items-center justify-center ${
 s.done ? 'bg-brand-500' : 'bg-brand-100'
 }`}
 >
 {s.done ? (
 <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
 ) : (
 <CircleDot className="w-2.5 h-2.5 text-brand-600 animate-pulse-glow" />
 )}
 </span>
 <div className={`text-sm ${s.done ? 'text-zinc-500' : 'text-zinc-900 font-medium'}`}>
 {s.message}
 </div>
 </li>
 ))}
 </ol>
 </div>
 )}

 {/* Score grid, fills in progressively */}
 <div className="card p-6">
 <div className="flex items-center justify-between mb-4">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500">Score profile</div>
 <div className="text-xs text-zinc-400 font-mono">
 {Object.keys(partial.scores).length}/6 scored
 </div>
 </div>

 <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
 {SCORE_META.map(({ key, label, desc }) => {
 const score = result?.scores[key] ?? partial.scores[key];
 const has = typeof score === 'number';
 const tone = has ? scoreTone(score!) : null;
 return (
 <div
 key={key}
 className={`rounded-xl border p-4 transition-all ${
 has ? 'border-zinc-200 bg-white' : 'border-zinc-100 bg-zinc-50/50 shimmer-bg'
 }`}
 >
 <div className="flex items-baseline justify-between">
 <div className="text-xs font-medium text-zinc-700">{label}</div>
 {has ? (
 <div className={`text-2xl font-semibold tabular-nums ${tone!.text}`}>
 <AnimatedNumber value={score!} />
 </div>
 ) : (
 <div className="text-2xl font-semibold tabular-nums text-zinc-300">, </div>
 )}
 </div>
 <div className="text-[11px] text-zinc-500 mt-0.5 mb-2">{desc}</div>
 <div className="h-1 bg-zinc-100 rounded-full overflow-hidden">
 {has && (
 <div
 className={`h-full bg-gradient-to-r ${tone!.bar} rounded-full transition-all duration-700`}
 style={{ width: `${score}%` }}
 />
 )}
 </div>
 </div>
 );
 })}
 </div>
 </div>

 {/* Overall score + summary, appears when all scores in */}
 {dashboardScores && overallSummary && (
 <div className="card p-8 grid md:grid-cols-[auto_1fr] gap-8 items-center animate-fade-in-up">
 <div>
 <div className={`text-7xl font-semibold tabular-nums tracking-tight ${scoreTone(overallScore).text}`}>
 <AnimatedNumber value={overallScore} />
 </div>
 <div className="text-xs uppercase tracking-[0.18em] text-zinc-500 mt-1">
 Overall · {scoreLabel(overallScore)}
 </div>
 </div>
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-2 flex items-center gap-1.5">
 <Sparkles className="w-3 h-3" /> Editor&apos;s take
 </div>
 <p className="text-zinc-800 leading-relaxed">{overallSummary}</p>
 </div>
 </div>
 )}

 {/* Radar chart, appears when scores complete */}
 {dashboardScores && (
 <div className="card p-6 animate-fade-in-up">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-4">Visual profile</div>
 <div className="h-72 max-w-md mx-auto">{radarData && <Radar data={radarData} options={radarOptions} />}</div>
 </div>
 )}

 {/* Stats bar */}
 {(partial.yourWordCount !== undefined || result) && (
 <div className="card p-5 grid grid-cols-3 divide-x divide-zinc-200">
 <Stat label="Your words" value={result?.insights.yourWordCount ?? partial.yourWordCount ?? 0} />
 <Stat
 label="Competitor avg"
 value={result?.insights.competitorAvgWordCount ?? partial.competitorAvgWordCount ?? 0}
 />
 <Stat
 label="Δ vs avg"
 value={
 (result?.insights.yourWordCount ?? partial.yourWordCount ?? 0) -
 (result?.insights.competitorAvgWordCount ?? partial.competitorAvgWordCount ?? 0)
 }
 accent={
 (result?.insights.yourWordCount ?? partial.yourWordCount ?? 0) >=
 (result?.insights.competitorAvgWordCount ?? partial.competitorAvgWordCount ?? 0)
 ? 'text-brand-600'
 : 'text-amber-600'
 }
 signed
 />
 </div>
 )}

 {/* Tabs, only show when at least one insight or competitors exist */}
 {(anyInsight || (partial.competitors && partial.competitors.length > 0)) && (
 <div className="card overflow-hidden animate-fade-in-up">
 <div className="flex border-b border-zinc-200 overflow-x-auto">
 {(
 [
 { key: 'edge', label: 'Your edge', icon: Gem, count: informationGainDetail?.uniqueGains.length ?? 0 },
 { key: 'changes', label: 'Recommended changes', icon: Target, count: recommendedChanges?.length ?? 0 },
 { key: 'unique', label: 'Unique strengths', icon: Star, count: uniqueElements?.length ?? 0 },
 { key: 'missing', label: 'Missing topics', icon: AlertTriangle, count: missingTopics?.length ?? 0 },
 { key: 'competitors', label: 'Competitors', icon: Globe, count: (partial.competitors ?? result?.competitors ?? []).length },
 ] as const
 ).map(({ key, label, icon: Icon, count }) => (
 <button
 key={key}
 onClick={() => setActiveTab(key)}
 className={`relative flex items-center gap-2 px-5 py-3.5 text-sm whitespace-nowrap transition-colors ${
 activeTab === key ? 'text-zinc-900' : 'text-zinc-500 hover:text-zinc-800'
 }`}
 >
 <Icon className="w-3.5 h-3.5" />
 <span>{label}</span>
 <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-md bg-zinc-100 text-zinc-600">
 {count}
 </span>
 {activeTab === key && (
 <span className="absolute bottom-0 left-3 right-3 h-0.5 bg-brand-500 rounded-full" />
 )}
 </button>
 ))}
 </div>

 <div className="p-6">
 {activeTab === 'edge' && (
 informationGainDetail ? (
 <InformationGainPanel detail={informationGainDetail} />
 ) : (
 <PlaceholderRows />
 )
 )}

 {activeTab === 'changes' && (
 recommendedChanges ? (
 <div className="grid gap-3">
 {recommendedChanges.map((c, i) => (
 <div key={i} className="rounded-xl border border-zinc-200 hover:border-zinc-300 hover:shadow-sm transition-all p-5 bg-white">
 <div className="flex items-start justify-between gap-4 mb-2">
 <div className="text-[11px] text-zinc-500 uppercase tracking-wider">{c.category}</div>
 <span className={`text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded border ${priorityTone(c.priority)}`}>
 {c.priority}
 </span>
 </div>
 <h4 className="text-base font-semibold text-zinc-900 mb-1">{c.title}</h4>
 <p className="text-sm text-zinc-600 leading-relaxed mb-3">{c.description}</p>
 <div className="flex items-start gap-2 text-sm text-zinc-800 border-t border-zinc-100 pt-3">
 <ChevronRight className="w-4 h-4 mt-0.5 text-brand-600 flex-shrink-0" />
 <span>{c.action}</span>
 </div>
 </div>
 ))}
 </div>
 ) : (
 <PlaceholderRows />
 )
 )}

 {activeTab === 'unique' && (
 uniqueElements ? (
 <div className="grid gap-3">
 {uniqueElements.length === 0 && (
 <p className="text-sm text-zinc-500">No unique strengths identified.</p>
 )}
 {uniqueElements.map((e, i) => (
 <div key={i} className="rounded-xl border border-zinc-200 hover:border-zinc-300 transition-all p-4 bg-white">
 <div className="flex items-center justify-between mb-2">
 <span className="text-[10px] font-medium uppercase tracking-wider text-brand-700 px-2 py-0.5 rounded border border-brand-200 bg-brand-50">
 {e.type}
 </span>
 <span className="text-xs text-zinc-500 font-mono">{e.confidence}% confidence</span>
 </div>
 <p className="text-sm text-zinc-800 leading-relaxed">{e.content}</p>
 </div>
 ))}
 </div>
 ) : (
 <PlaceholderRows />
 )
 )}

 {activeTab === 'missing' && (
 missingTopics ? (
 <ul className="space-y-2">
 {missingTopics.map((t, i) => (
 <li key={i} className="rounded-xl border border-zinc-200 hover:border-zinc-300 px-4 py-3 flex items-start gap-3 bg-white">
 <AlertTriangle className="w-4 h-4 text-amber-500 mt-0.5 flex-shrink-0" />
 <span className="text-sm text-zinc-800">{t}</span>
 </li>
 ))}
 </ul>
 ) : (
 <PlaceholderRows />
 )
 )}

 {activeTab === 'competitors' && (
 <div className="grid gap-2">
 {(partial.competitors ?? result?.competitors ?? []).map((c, i) => (
 <a
 key={i}
 href={c.url}
 target="_blank"
 rel="noopener noreferrer"
 className="rounded-xl border border-zinc-200 hover:border-zinc-300 hover:shadow-sm transition-all p-4 flex gap-4 bg-white group"
 >
 <div className="flex-shrink-0 w-8 h-8 rounded-lg bg-zinc-100 flex items-center justify-center text-xs font-mono text-zinc-600 group-hover:bg-brand-50 group-hover:text-brand-700 transition-colors">
 {i + 1}
 </div>
 <div className="min-w-0 flex-1">
 <div className="text-sm font-medium text-zinc-900 truncate">{c.title}</div>
 <div className="text-xs text-zinc-500 truncate font-mono">{c.url}</div>
 {c.snippet && <p className="text-xs text-zinc-600 mt-1.5 line-clamp-2">{c.snippet}</p>}
 <div className="text-[10px] font-mono text-zinc-400 mt-2">{c.wordCount.toLocaleString()} words</div>
 </div>
 </a>
 ))}
 </div>
 )}
 </div>
 </div>
 )}

 {/* Strategic direction */}
 {recommendations && recommendations.length > 0 && (
 <div className="card p-6 animate-fade-in-up">
 <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-zinc-500 mb-4">
 <TrendingUp className="w-3.5 h-3.5" />
 Strategic direction
 </div>
 <ul className="space-y-2.5">
 {recommendations.map((r, i) => (
 <li key={i} className="flex items-start gap-3 text-sm text-zinc-800">
 <span className="text-zinc-400 font-mono text-xs mt-0.5">0{i + 1}</span>
 <span className="leading-relaxed">{r}</span>
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Full rewrite, hidden via feature flag while we stabilize quality */}
 {REWRITE_ENABLED && result && (
 <div>
 {!rewrite && !rewriteLoading && (
 <div className="card p-8 flex flex-col md:flex-row items-start md:items-center gap-6 justify-between bg-gradient-to-br from-brand-50 via-white to-accent-50/40 border-brand-200">
 <div>
 <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 mb-2 font-semibold">
 <Wand2 className="w-3.5 h-3.5" /> Human-style rewrite · 3-step pipeline
 </div>
 <h3 className="text-xl font-bold mb-1 text-ink">Generate a full rewrite</h3>
 <p className="text-sm text-zinc-600 max-w-md">
 Plan → write → review. Each step runs as its own focused model call so nothing times out.
 Written to score 60%+ on human-detector tools.
 </p>
 </div>
 <button onClick={handleRewrite} className="brand-button flex-shrink-0">
 Rewrite article <ArrowRight className="w-4 h-4" />
 </button>
 </div>
 )}

 {rewriteLoading && (
 <div className="card p-6 space-y-5">
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">
 Rewriting · 3-step pipeline
 </div>
 <ol className="space-y-3">
 {rewriteSteps.map((s) => (
 <li key={s.id} className="step-line">
 <span
 className={`absolute left-0 top-1 w-4 h-4 rounded-full flex items-center justify-center ${
 s.done ? 'bg-brand-500' : 'bg-brand-100'
 }`}
 >
 {s.done ? (
 <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} />
 ) : (
 <CircleDot className="w-2.5 h-2.5 text-brand-600 animate-pulse-glow" />
 )}
 </span>
 <div className={`text-sm ${s.done ? 'text-zinc-500' : 'text-ink font-medium'}`}>
 {s.message}
 </div>
 </li>
 ))}
 {rewriteSteps.length === 0 && (
 <li className="text-sm text-zinc-500 flex items-center gap-2">
 <Loader2 className="w-4 h-4 text-brand-600 animate-spin" />
 Spinning up the editor…
 </li>
 )}
 </ol>
 </div>

 {rewritePreview && (
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-2">
 Live draft (full review still in progress)
 </div>
 <div className="max-h-72 overflow-y-auto rounded-lg bg-zinc-50 border border-zinc-200 p-4">
 <pre className="whitespace-pre-wrap text-xs leading-relaxed font-sans text-zinc-700">
 {rewritePreview}
 </pre>
 </div>
 </div>
 )}
 </div>
 )}

 {rewriteError && (
 <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
 <AlertTriangle className="w-4 h-4" /> {rewriteError}
 </div>
 )}

 {rewrite && (
 <div className="space-y-4">
 <div className="card p-6">
 <div className="flex items-start justify-between gap-4 mb-3">
 <div>
 <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 mb-2">
 <Wand2 className="w-3.5 h-3.5" /> Rewritten article
 </div>
 <p className="text-sm text-zinc-600 leading-relaxed max-w-2xl">{rewrite.summary}</p>
 </div>
 <button onClick={copyRewrite} className="ghost-button flex-shrink-0">
 {copied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
 {copied ? 'Copied' : 'Copy'}
 </button>
 </div>

 <div className="flex items-center gap-3 text-xs text-zinc-500 font-mono mb-4 pb-4 border-b border-zinc-200">
 <span>{rewrite.originalWordCount.toLocaleString()} words</span>
 <ArrowRight className="w-3 h-3" />
 <span className="text-zinc-800">{rewrite.rewrittenWordCount.toLocaleString()} words</span>
 <span className="text-zinc-300">·</span>
 <span>{(rewrite.processingTime / 1000).toFixed(1)}s</span>
 </div>

 <div className="max-h-[600px] overflow-y-auto rounded-xl bg-zinc-50 border border-zinc-200 p-5">
 <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans text-zinc-800">
 {rewrite.rewrittenContent}
 </pre>
 </div>
 </div>

 {rewrite.changes.length > 0 && (
 <div className="card p-6">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-4">
 Changes made · {rewrite.changes.length}
 </div>
 <div className="grid gap-3">
 {rewrite.changes.map((c, i) => (
 <div key={i} className="rounded-xl border border-zinc-200 hover:border-zinc-300 transition-all p-4 bg-white">
 <div className="flex items-center gap-2 mb-2">
 <span className="text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded border border-zinc-200 bg-zinc-50 text-zinc-700">
 {c.type}
 </span>
 {c.paragraphIndex && (
 <span className="text-[10px] font-mono text-zinc-500">¶ {c.paragraphIndex}</span>
 )}
 </div>
 <p className="text-sm text-zinc-800 leading-relaxed mb-3">{c.reason}</p>
 {(c.originalText || c.newText) && (
 <div className="grid sm:grid-cols-2 gap-2 mt-2">
 {c.originalText && (
 <div className="rounded-lg border border-rose-200 bg-rose-50 p-3">
 <div className="text-[10px] uppercase tracking-wider text-rose-700 font-medium mb-1.5">
 Before
 </div>
 <div className="text-xs text-zinc-700 line-through decoration-rose-400 leading-relaxed">
 {c.originalText}
 </div>
 </div>
 )}
 {c.newText && (
 <div className="rounded-lg border border-brand-200 bg-brand-50 p-3">
 <div className="text-[10px] uppercase tracking-wider text-brand-700 font-medium mb-1.5">
 After
 </div>
 <div className="text-xs text-zinc-800 leading-relaxed">{c.newText}</div>
 </div>
 )}
 </div>
 )}
 </div>
 ))}
 </div>
 </div>
 )}
 </div>
 )}
 </div>
 )}
 </section>
 )}
 </>
 )}
 </main>

 <footer className="relative border-t border-zinc-200/70 mt-20 bg-white/40 backdrop-blur-sm">
 <div className="max-w-7xl mx-auto px-6 py-6 text-xs text-zinc-500 flex items-center justify-between">
 <span className="font-mono">Content Gain · v1</span>
 <span>Designed for writers who outrank.</span>
 </div>
 </footer>
 </div>
 );
}

const GAIN_TYPE_LABEL: Record<string, string> = {
 'novel-data': 'Novel data',
 'novel-framing': 'Novel framing',
 'expert-perspective': 'Expert perspective',
 'unique-angle': 'Unique angle',
 'practical-detail': 'Practical detail',
 'comparative-framework': 'Comparative framework',
 'edge-case-handling': 'Edge case handling',
 'recency-update': 'Recency update',
};

const weightTone = (w: string) => {
 if (w === 'high') return 'border-brand-300 text-brand-700 bg-brand-50';
 if (w === 'medium') return 'border-sky-200 text-sky-700 bg-sky-50';
 return 'border-zinc-200 text-zinc-600 bg-zinc-50';
};

function InformationGainPanel({ detail }: { detail: InformationGainResult }) {
 const highCount = detail.uniqueGains.filter((g) => g.weight === 'high').length;
 const mediumCount = detail.uniqueGains.filter((g) => g.weight === 'medium').length;
 const lowCount = detail.uniqueGains.filter((g) => g.weight === 'low').length;

 return (
 <div className="space-y-6">
 {/* Verdict + scoring breakdown */}
 <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-5">
 <div className="flex items-start gap-3">
 <div className="w-9 h-9 rounded-lg bg-brand-600 flex items-center justify-center flex-shrink-0">
 <Gem className="w-4 h-4 text-white" />
 </div>
 <div className="flex-1">
 <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.15em] text-brand-700 font-medium mb-1">
 Information gain verdict
 <span className="text-brand-600/60">·</span>
 <span className="text-brand-700/80">{detail.queryIntent} intent</span>
 </div>
 <p className="text-sm text-zinc-800 leading-relaxed">{detail.reasoning}</p>
 </div>
 </div>

 <div className="grid grid-cols-3 gap-3 mt-5">
 <ScoreChip label="High-weight gains" value={highCount} tone="brand" />
 <ScoreChip label="Medium gains" value={mediumCount} tone="sky" />
 <ScoreChip label="Low gains" value={lowCount} tone="zinc" />
 </div>

 <div className="mt-4 pt-4 border-t border-brand-200/60 grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
 <BreakdownCell label="Raw points" value={`+${detail.scoreBreakdown.rawGainPoints}`} positive />
 <BreakdownCell label="Duplication penalty" value={`−${detail.scoreBreakdown.duplicationPenalty}`} />
 <BreakdownCell label="Hallucination penalty" value={`−${detail.scoreBreakdown.hallucinationPenalty}`} />
 <BreakdownCell label="Final" value={`${detail.scoreBreakdown.final}`} bold />
 </div>
 </div>

 {/* What you have */}
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3 flex items-center gap-1.5">
 <Gem className="w-3.5 h-3.5 text-brand-600" />
 What you have that competitors don&apos;t
 <span className="text-zinc-400">· {detail.uniqueGains.length}</span>
 </div>
 {detail.uniqueGains.length === 0 ? (
 <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-5 text-sm text-zinc-600">
 No clear information gain detected. The article largely mirrors what competitors cover.
 Add original data, a new framing, or an unaddressed audience to differentiate.
 </div>
 ) : (
 <div className="grid gap-2">
 {detail.uniqueGains.map((g, i) => (
 <div key={i} className="rounded-xl border border-zinc-200 hover:border-brand-300 transition-all p-4 bg-white">
 <div className="flex items-center gap-2 flex-wrap mb-2">
 <span className="text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded border border-brand-200 text-brand-700 bg-brand-50">
 {GAIN_TYPE_LABEL[g.type] || g.type}
 </span>
 <span className={`text-[10px] font-medium uppercase tracking-wider px-2 py-0.5 rounded border ${weightTone(g.weight)}`}>
 {g.weight} weight
 </span>
 {g.competitorsCovering === 0 ? (
 <span className="text-[10px] font-mono text-emerald-600 px-1.5 py-0.5 rounded bg-emerald-50 border border-emerald-200">
 0 / many competitors
 </span>
 ) : (
 <span className="text-[10px] font-mono text-zinc-500 px-1.5 py-0.5 rounded bg-zinc-50 border border-zinc-200">
 touched by {g.competitorsCovering} competitor{g.competitorsCovering === 1 ? '' : 's'}
 </span>
 )}
 </div>
 <p className="text-sm text-zinc-800 leading-relaxed mb-2">{g.content}</p>
 <div className="text-xs text-zinc-500 italic leading-relaxed">{g.evidence}</div>
 </div>
 ))}
 </div>
 )}
 </div>

 {/* Coverage gaps */}
 {detail.coverageGaps.length > 0 && (
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3 flex items-center gap-1.5">
 <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
 Subtopic gaps inside themes you cover
 <span className="text-zinc-400">· {detail.coverageGaps.length}</span>
 </div>
 <ul className="grid gap-2">
 {detail.coverageGaps.map((c, i) => (
 <li key={i} className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-700 flex items-start gap-2">
 <span className="text-zinc-400 font-mono text-xs mt-0.5">{i + 1}.</span>
 <span>{c}</span>
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Duplicated claims */}
 {detail.duplicatedClaims.length > 0 && (
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3 flex items-center gap-1.5">
 <XCircle className="w-3.5 h-3.5 text-rose-500" />
 Template content, same as competitors
 <span className="text-zinc-400">· {detail.duplicatedClaims.length}</span>
 </div>
 <ul className="grid gap-2">
 {detail.duplicatedClaims.map((d, i) => (
 <li key={i} className="rounded-lg border border-rose-100 bg-rose-50/40 px-3 py-2 text-sm text-zinc-700 flex items-start gap-2">
 <span className="text-rose-400 font-mono text-xs mt-0.5">−</span>
 <span>{d}</span>
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Anti-gains caught */}
 {detail.antiGains.length > 0 && (
 <div>
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3 flex items-center gap-1.5">
 <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
 False positives the analyst caught
 <span className="text-zinc-400">· {detail.antiGains.length}</span>
 </div>
 <ul className="grid gap-2">
 {detail.antiGains.map((a, i) => (
 <li key={i} className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-sm text-zinc-700">
 {a}
 </li>
 ))}
 </ul>
 </div>
 )}

 {/* Coverage maps */}
 <details className="rounded-xl border border-zinc-200 bg-white">
 <summary className="cursor-pointer select-none px-4 py-3 text-xs uppercase tracking-[0.15em] text-zinc-500 hover:text-zinc-700">
 Coverage maps · how the analyst saw the content
 </summary>
 <div className="px-4 pb-4 grid sm:grid-cols-2 gap-4">
 <div>
 <div className="text-xs font-medium text-zinc-700 mb-2">Your article covers</div>
 <ul className="space-y-1.5 text-xs text-zinc-600">
 {detail.userCoverage.map((t, i) => (
 <li key={i} className="flex items-start gap-1.5">
 <span className="text-brand-500 mt-0.5">●</span>
 <span>{t}</span>
 </li>
 ))}
 </ul>
 </div>
 <div>
 <div className="text-xs font-medium text-zinc-700 mb-2">Competitors collectively cover</div>
 <ul className="space-y-1.5 text-xs text-zinc-600">
 {detail.competitorCoverage.map((t, i) => (
 <li key={i} className="flex items-start gap-1.5">
 <span className="text-zinc-400 mt-0.5">○</span>
 <span>{t}</span>
 </li>
 ))}
 </ul>
 </div>
 </div>
 </details>
 </div>
 );
}

function ScoreChip({ label, value, tone }: { label: string; value: number; tone: 'brand' | 'sky' | 'zinc' }) {
 const styles =
 tone === 'brand'
 ? 'border-brand-200 bg-white'
 : tone === 'sky'
 ? 'border-sky-200 bg-white'
 : 'border-zinc-200 bg-white';
 const textColor =
 tone === 'brand' ? 'text-brand-700' : tone === 'sky' ? 'text-sky-700' : 'text-zinc-700';
 return (
 <div className={`rounded-lg border px-3 py-2 ${styles}`}>
 <div className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</div>
 <div className={`text-2xl font-semibold tabular-nums ${textColor}`}>{value}</div>
 </div>
 );
}

function BreakdownCell({
 label,
 value,
 positive,
 bold,
}: {
 label: string;
 value: string;
 positive?: boolean;
 bold?: boolean;
}) {
 return (
 <div>
 <div className="text-[10px] uppercase tracking-wider text-zinc-500">{label}</div>
 <div
 className={`font-mono tabular-nums ${bold ? 'text-base font-semibold text-zinc-900' : 'text-sm'} ${
 positive ? 'text-emerald-600' : !bold ? 'text-zinc-700' : ''
 }`}
 >
 {value}
 </div>
 </div>
 );
}

function PlaceholderRows() {
 return (
 <div className="grid gap-3">
 {[0, 1, 2].map((i) => (
 <div
 key={i}
 className="rounded-xl border border-zinc-100 bg-zinc-50/60 h-20 shimmer-bg"
 style={{ animationDelay: `${i * 0.2}s` }}
 />
 ))}
 <div className="text-xs text-zinc-400 font-mono text-center mt-2">Analyst writing…</div>
 </div>
 );
}

function Stat({
 label,
 value,
 accent,
 signed,
}: {
 label: string;
 value: number;
 accent?: string;
 signed?: boolean;
}) {
 return (
 <div className="px-5 first:pl-0 last:pr-0">
 <div className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 mb-1">{label}</div>
 <div className={`text-2xl font-semibold tabular-nums ${accent ?? 'text-zinc-900'}`}>
 {signed && value >= 0 ? '+' : ''}
 <AnimatedNumber value={value} />
 </div>
 </div>
 );
}

interface ContentCreationPanelProps {
 clients: Client[];
 selectedClientId: string;
 setSelectedClientId: (s: string) => void;
 showAddClient: boolean;
 setShowAddClient: (b: boolean) => void;
 newClientName: string;
 setNewClientName: (s: string) => void;
 newClientDomain: string;
 setNewClientDomain: (s: string) => void;
 addingClient: boolean;
 clientError: string;
 handleAddClient: () => void;
 contentTopic: string;
 setContentTopic: (s: string) => void;
 contentPrimaryKw: string;
 setContentPrimaryKw: (s: string) => void;
 contentSecondaryKw: string;
 setContentSecondaryKw: (s: string) => void;
 contentCountry: string;
 setContentCountry: (s: string) => void;
 contentLoading: boolean;
 contentSteps: StreamStep[];
 contentError: string;
 outline: ContentOutline | null;
 competitorKw: CompetitorKeywords | null;
 contentCompetitors: { url: string; title: string; snippet: string }[];
 onGenerate: () => void;
 projects: ContentProject[];
 activeProjectId: string;
 loadProject: (id: string) => void;
 deleteProject: (id: string) => void;
 onNewOutline: () => void;
 outlineEditing: boolean;
 setOutlineEditing: (b: boolean) => void;
 outlineSaving: boolean;
 updateOutline: (updater: (o: ContentOutline) => ContentOutline) => void;
 saveOutline: () => void;
 generateLoading: boolean;
 generateSteps: StreamStep[];
 generateError: string;
 generatedContent: string;
 generatedWordCount: number;
 contentCopied: boolean;
 onGenerateContent: () => void;
 onCopyGenerated: () => void;
}

function ContentCreationPanel(p: ContentCreationPanelProps) {
 const selectedClient = p.clients.find((c) => c.id === p.selectedClientId);

 return (
 <section className="space-y-6 animate-fade-in-up">
 {!p.outline && !p.contentLoading && (
 <>
 <div className="text-center max-w-3xl mx-auto mb-2">
 <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-zinc-200 bg-white text-[11px] uppercase tracking-wider text-zinc-600 mb-6">
 <FileText className="w-3 h-3" /> Content creation
 </div>
 <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mb-4 glow-text">
 Plan content that ranks
 </h1>
 <p className="text-zinc-600 text-lg leading-relaxed">
 Pick a client, give us a topic and keywords. We pull the top of Google, extract the
 keyword cluster, and design an SEO outline you can edit before generating the full piece.
 </p>
 </div>

 <div className="max-w-3xl mx-auto card p-8 space-y-6">
 {/* Client picker */}
 <div>
 <div className="flex items-center justify-between mb-2">
 <label className="block text-sm font-medium text-zinc-800">
 Client <span className="text-zinc-400">, brand context for the article</span>
 </label>
 <button
 type="button"
 onClick={() => p.setShowAddClient(!p.showAddClient)}
 className="text-xs text-brand-600 hover:text-brand-700 inline-flex items-center gap-1"
 >
 {p.showAddClient ? 'Cancel' : (<><Plus className="w-3 h-3" /> Add client</>)}
 </button>
 </div>

 {p.showAddClient ? (
 <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 space-y-3">
 <input
 type="text"
 placeholder="Client name (e.g. GrowthByte)"
 value={p.newClientName}
 onChange={(e) => p.setNewClientName(e.target.value)}
 className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-lg text-sm text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 <input
 type="text"
 placeholder="Domain (e.g. growthbyte.ai)"
 value={p.newClientDomain}
 onChange={(e) => p.setNewClientDomain(e.target.value)}
 className="w-full px-3 py-2 bg-white border border-zinc-200 rounded-lg text-sm text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 <div className="flex items-center justify-between gap-3">
 <p className="text-xs text-zinc-500">
 We'll fetch the homepage and extract brand context automatically.
 </p>
 <button
 onClick={p.handleAddClient}
 disabled={p.addingClient}
 className="brand-button text-xs px-3 py-2 disabled:opacity-50"
 >
 {p.addingClient ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
 {p.addingClient ? 'Adding…' : 'Add client'}
 </button>
 </div>
 </div>
 ) : (
 <select
 value={p.selectedClientId}
 onChange={(e) => p.setSelectedClientId(e.target.value)}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 transition-all"
 >
 <option value="">No client (generic content)</option>
 {p.clients.map((c) => (
 <option key={c.id} value={c.id}>{c.name} · {c.domain}</option>
 ))}
 </select>
 )}

 {p.clientError && (
 <div className="text-xs text-rose-700 mt-2 flex items-center gap-1.5">
 <AlertTriangle className="w-3.5 h-3.5" /> {p.clientError}
 </div>
 )}

 {selectedClient && selectedClient.domain_context && (
 <div className="mt-3 text-xs text-zinc-600 rounded-lg bg-brand-50 border border-brand-200 p-3">
 <div className="font-medium text-brand-700 mb-1 flex items-center gap-1.5">
 <Building2 className="w-3.5 h-3.5" /> Brand context loaded
 </div>
 {selectedClient.domain_context.industry && <div>Industry: {selectedClient.domain_context.industry}</div>}
 {selectedClient.domain_context.audience && <div>Audience: {selectedClient.domain_context.audience}</div>}
 {selectedClient.domain_context.toneOfVoice && <div>Voice: {selectedClient.domain_context.toneOfVoice}</div>}
 </div>
 )}
 </div>

 {/* Topic + Country */}
 <div className="grid sm:grid-cols-[1fr_auto] gap-3">
 <div>
 <label className="block text-sm font-medium text-zinc-800 mb-2">
 Topic <span className="text-zinc-400">, what readers will search</span>
 </label>
 <input
 type="text"
 placeholder="best running shoes for beginners"
 value={p.contentTopic}
 onChange={(e) => p.setContentTopic(e.target.value)}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 </div>
 <div>
 <label className="block text-sm font-medium text-zinc-800 mb-2">
 Country
 </label>
 <select
 value={p.contentCountry}
 onChange={(e) => p.setContentCountry(e.target.value)}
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
 Primary keywords <span className="text-zinc-400">, comma-separated</span>
 </label>
 <input
 type="text"
 placeholder="running shoes for beginners, best running shoes 2025"
 value={p.contentPrimaryKw}
 onChange={(e) => p.setContentPrimaryKw(e.target.value)}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 </div>
 <div>
 <label className="block text-sm font-medium text-zinc-800 mb-2">
 Secondary keywords
 </label>
 <input
 type="text"
 placeholder="cushioned shoes, stability shoes, overpronation"
 value={p.contentSecondaryKw}
 onChange={(e) => p.setContentSecondaryKw(e.target.value)}
 className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 </div>
 </div>

 {p.contentError && (
 <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
 <AlertTriangle className="w-4 h-4 flex-shrink-0" /> {p.contentError}
 </div>
 )}

 <button onClick={p.onGenerate} className="brand-button w-full py-3.5 group">
 <span>Generate SEO outline</span>
 <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
 </button>
 </div>

 {/* Past projects for this client */}
 {p.selectedClientId && p.projects.length > 0 && (
 <div className="max-w-3xl mx-auto card p-6">
 <div className="flex items-center justify-between mb-4">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 flex items-center gap-1.5">
 <List className="w-3.5 h-3.5" /> Saved projects for this client
 </div>
 <div className="text-xs text-zinc-400 font-mono">{p.projects.length}</div>
 </div>
 <div className="grid gap-2">
 {p.projects.map((proj) => (
 <div
 key={proj.id}
 className="group rounded-xl border border-zinc-200 hover:border-brand-300 hover:bg-brand-50/30 transition-all p-4 flex items-start justify-between gap-3"
 >
 <button
 onClick={() => p.loadProject(proj.id)}
 className="flex-1 text-left min-w-0"
 >
 <div className="font-medium text-ink text-sm truncate">{proj.topic}</div>
 <div className="text-xs text-zinc-500 mt-1 flex items-center gap-2 flex-wrap">
 <span className="text-[10px] font-medium uppercase tracking-wider px-1.5 py-0.5 rounded border border-brand-200 bg-brand-50 text-brand-700">
 {proj.status.replace('_', ' ')}
 </span>
 {proj.country && (
 <span className="text-[10px] font-mono text-zinc-500 px-1.5 py-0.5 rounded bg-zinc-100">
 {proj.country.toUpperCase()}
 </span>
 )}
 {(proj.primary_keywords || []).slice(0, 2).map((k) => (
 <span key={k} className="text-[10px] text-zinc-600 truncate max-w-[150px]">{k}</span>
 ))}
 <span className="text-[10px] text-zinc-400 font-mono ml-auto">
 {new Date(proj.created_at).toLocaleDateString()}
 </span>
 </div>
 </button>
 <button
 onClick={() => p.deleteProject(proj.id)}
 className="text-zinc-400 hover:text-rose-600 transition-colors flex-shrink-0 p-1"
 aria-label="Delete project"
 >
 <XCircle className="w-4 h-4" />
 </button>
 </div>
 ))}
 </div>
 </div>
 )}
 </>
 )}

 {p.contentLoading && (
 <div className="max-w-3xl mx-auto card p-6 space-y-4">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">
 Outline pipeline · live progress
 </div>
 <ol className="space-y-3">
 {p.contentSteps.map((s) => (
 <li key={s.id} className="step-line">
 <span className={`absolute left-0 top-1 w-4 h-4 rounded-full flex items-center justify-center ${s.done ? 'bg-brand-500' : 'bg-brand-100'}`}>
 {s.done ? <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} /> : <CircleDot className="w-2.5 h-2.5 text-brand-600 animate-pulse-glow" />}
 </span>
 <div className={`text-sm ${s.done ? 'text-zinc-500' : 'text-ink font-medium'}`}>{s.message}</div>
 </li>
 ))}
 {p.contentSteps.length === 0 && (
 <li className="text-sm text-zinc-500 flex items-center gap-2">
 <Loader2 className="w-4 h-4 text-brand-600 animate-spin" />
 Spinning up…
 </li>
 )}
 </ol>
 </div>
 )}

 {p.outline && (
 <div className="space-y-4 animate-fade-in-up">
 <div className="flex items-center justify-between">
 <button
 onClick={p.onNewOutline}
 className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-ink transition-colors"
 >
 <ArrowLeft className="w-4 h-4" /> New outline
 </button>
 {p.activeProjectId && (
 <div className="text-xs text-zinc-500 font-mono">saved · {p.activeProjectId.slice(0, 8)}</div>
 )}
 </div>

 {/* Header card */}
 <div className="card p-6">
 <div className="flex items-start justify-between gap-3 mb-3">
 <div className="text-xs uppercase tracking-[0.15em] text-brand-700 font-semibold flex items-center gap-1.5">
 <FileText className="w-3.5 h-3.5" /> SEO outline {p.outlineEditing ? '· editing' : 'ready'}
 </div>
 <div className="flex items-center gap-2">
 {!p.outlineEditing ? (
 <button onClick={() => p.setOutlineEditing(true)} className="ghost-button text-xs">
 <Edit3 className="w-3.5 h-3.5" /> Edit
 </button>
 ) : (
 <button onClick={p.saveOutline} disabled={p.outlineSaving} className="brand-button text-xs px-3 py-2 disabled:opacity-50">
 {p.outlineSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
 {p.outlineSaving ? 'Saving' : 'Save'}
 </button>
 )}
 </div>
 </div>
 {p.outlineEditing ? (
 <>
 <input
 type="text"
 value={p.outline.metaTitle}
 onChange={(e) => p.updateOutline((o) => ({ ...o, metaTitle: e.target.value }))}
 className="w-full px-3 py-2 text-2xl font-bold text-ink bg-white border border-zinc-200 rounded-lg mb-2 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 placeholder="Meta title"
 />
 <textarea
 value={p.outline.metaDescription}
 onChange={(e) => p.updateOutline((o) => ({ ...o, metaDescription: e.target.value }))}
 rows={2}
 className="w-full px-3 py-2 text-sm text-zinc-700 bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 placeholder="Meta description"
 />
 </>
 ) : (
 <>
 <h2 className="text-2xl font-bold text-ink mb-2">{p.outline.metaTitle || p.outline.topic}</h2>
 <p className="text-sm text-zinc-600 leading-relaxed">{p.outline.metaDescription}</p>
 </>
 )}
 <div className="flex items-center gap-3 mt-4 text-xs text-zinc-500 font-mono">
 <span><strong className="text-ink">{p.outline.sections.length}</strong> sections</span>
 <span className="text-zinc-300">·</span>
 <span><strong className="text-ink">{p.outline.totalTargetWordCount.toLocaleString()}</strong> target words</span>
 </div>
 </div>

 {/* Keyword cluster */}
 {(p.outline.primaryKeywords.length > 0 || p.outline.competitorKeywords.length > 0) && (
 <div className="card p-6">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">Keyword cluster</div>
 {p.outline.primaryKeywords.length > 0 && (
 <div className="mb-3">
 <div className="text-xs font-medium text-ink mb-1.5">Primary</div>
 <div className="flex flex-wrap gap-1.5">
 {p.outline.primaryKeywords.map((k) => (
 <span key={k} className="text-xs px-2 py-1 rounded-md border border-brand-300 bg-brand-50 text-brand-700 font-medium">{k}</span>
 ))}
 </div>
 </div>
 )}
 {p.outline.secondaryKeywords.length > 0 && (
 <div className="mb-3">
 <div className="text-xs font-medium text-ink mb-1.5">Secondary</div>
 <div className="flex flex-wrap gap-1.5">
 {p.outline.secondaryKeywords.map((k) => (
 <span key={k} className="text-xs px-2 py-1 rounded-md border border-zinc-200 bg-zinc-50 text-zinc-700">{k}</span>
 ))}
 </div>
 </div>
 )}
 {p.outline.competitorKeywords.length > 0 && (
 <div>
 <div className="text-xs font-medium text-ink mb-1.5">From competitors</div>
 <div className="flex flex-wrap gap-1.5">
 {p.outline.competitorKeywords.map((k) => (
 <span key={k} className="text-xs px-2 py-1 rounded-md border border-accent-200 bg-accent-50 text-accent-700">{k}</span>
 ))}
 </div>
 </div>
 )}
 </div>
 )}

 {/* Sections */}
 <div className="card p-6">
 <div className="flex items-center justify-between mb-4">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 flex items-center gap-1.5">
 <List className="w-3.5 h-3.5" /> Outline · {p.outline.sections.length} sections
 </div>
 {p.outlineEditing && (
 <button
 onClick={() => p.updateOutline((o) => ({
 ...o,
 sections: [...o.sections, { heading: 'New section', purpose: '', keyPoints: [''], targetKeywords: [], targetWordCount: 200 }],
 }))}
 className="ghost-button text-xs"
 >
 <Plus className="w-3.5 h-3.5" /> Add section
 </button>
 )}
 </div>
 <div className="space-y-3">
 {p.outline.sections.map((s, i) => (
 <div key={i} className="rounded-xl border border-zinc-200 p-4 bg-white">
 {p.outlineEditing ? (
 <SectionEditor
 section={s}
 index={i}
 total={p.outline!.sections.length}
 onChange={(updated) => p.updateOutline((o) => ({
 ...o,
 sections: o.sections.map((sec, j) => (j === i ? updated : sec)),
 }))}
 onRemove={() => p.updateOutline((o) => ({
 ...o,
 sections: o.sections.filter((_, j) => j !== i),
 }))}
 onMove={(dir) => p.updateOutline((o) => {
 const next = [...o.sections];
 const target = i + dir;
 if (target < 0 || target >= next.length) return o;
 [next[i], next[target]] = [next[target], next[i]];
 return { ...o, sections: next };
 })}
 />
 ) : (
 <>
 <div className="flex items-center justify-between gap-3 mb-1">
 <h3 className="text-base font-semibold text-ink">
 <span className="text-zinc-400 font-mono text-xs mr-2">H2 · {i + 1}</span>
 {s.heading}
 </h3>
 {s.targetWordCount && (
 <span className="text-xs font-mono text-zinc-500 whitespace-nowrap">{s.targetWordCount} words</span>
 )}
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

 {/* Generate content CTA / progress / result */}
 {!p.generatedContent && !p.generateLoading && (
 <div className="card glow-border p-8 flex flex-col md:flex-row items-start md:items-center gap-6 justify-between bg-gradient-to-br from-brand-50 via-white to-accent-50/30 border-brand-200">
 <div>
 <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 mb-2 font-semibold">
 <PlayCircle className="w-3.5 h-3.5" /> Step 2 · Write the article
 </div>
 <h3 className="text-xl font-bold mb-1 text-ink">Generate full content from this outline</h3>
 <p className="text-sm text-zinc-600 max-w-md">
 Uses your client's brand context, knowledge base, and the human-style guide. Aims for 60%+ human-detector score.
 </p>
 </div>
 <button onClick={p.onGenerateContent} className="brand-button flex-shrink-0">
 Generate content <ArrowRight className="w-4 h-4" />
 </button>
 </div>
 )}

 {p.generateLoading && (
 <div className="card p-6 space-y-4">
 <div className="text-xs uppercase tracking-[0.15em] text-zinc-500 mb-3">
 Writing article · live progress
 </div>
 <ol className="space-y-3">
 {p.generateSteps.map((s) => (
 <li key={s.id} className="step-line">
 <span className={`absolute left-0 top-1 w-4 h-4 rounded-full flex items-center justify-center ${s.done ? 'bg-brand-500' : 'bg-brand-100'}`}>
 {s.done ? <Check className="w-2.5 h-2.5 text-white" strokeWidth={3} /> : <CircleDot className="w-2.5 h-2.5 text-brand-600 animate-pulse-glow" />}
 </span>
 <div className={`text-sm ${s.done ? 'text-zinc-500' : 'text-ink font-medium'}`}>{s.message}</div>
 </li>
 ))}
 {p.generateSteps.length === 0 && (
 <li className="text-sm text-zinc-500 flex items-center gap-2">
 <Loader2 className="w-4 h-4 text-brand-600 animate-spin" />
 Spinning up the writer…
 </li>
 )}
 </ol>
 </div>
 )}

 {p.generateError && (
 <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
 <AlertTriangle className="w-4 h-4" /> {p.generateError}
 </div>
 )}

 {p.generatedContent && (
 <div className="card p-6">
 <div className="flex items-start justify-between gap-4 mb-3">
 <div>
 <div className="flex items-center gap-2 text-xs uppercase tracking-[0.15em] text-brand-700 mb-2 font-semibold">
 <FileText className="w-3.5 h-3.5" /> Generated article
 </div>
 <div className="text-xs text-zinc-500 font-mono">
 {p.generatedWordCount.toLocaleString()} words
 </div>
 </div>
 <div className="flex items-center gap-2">
 <button onClick={p.onCopyGenerated} className="ghost-button flex-shrink-0">
 {p.contentCopied ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
 {p.contentCopied ? 'Copied' : 'Copy'}
 </button>
 <button onClick={p.onGenerateContent} className="ghost-button flex-shrink-0">
 <PlayCircle className="w-3.5 h-3.5" /> Regenerate
 </button>
 </div>
 </div>

 <div className="max-h-[700px] overflow-y-auto rounded-xl bg-zinc-50 border border-zinc-200 p-5">
 <pre className="whitespace-pre-wrap text-sm leading-relaxed font-sans text-zinc-800">
 {p.generatedContent}
 </pre>
 </div>
 </div>
 )}
 </div>
 )}
 </section>
 );
}

function SectionEditor({
 section,
 index,
 total,
 onChange,
 onRemove,
 onMove,
}: {
 section: OutlineSection;
 index: number;
 total: number;
 onChange: (s: OutlineSection) => void;
 onRemove: () => void;
 onMove: (dir: -1 | 1) => void;
}) {
 const update = (patch: Partial<OutlineSection>) => onChange({ ...section, ...patch });
 const updateKeyPoint = (i: number, v: string) => {
   const next = [...section.keyPoints];
   next[i] = v;
   update({ keyPoints: next });
 };
 const removeKeyPoint = (i: number) => update({ keyPoints: section.keyPoints.filter((_, j) => j !== i) });
 const addKeyPoint = () => update({ keyPoints: [...section.keyPoints, ''] });

 return (
 <div className="space-y-2">
 <div className="flex items-center gap-2 mb-1">
 <span className="text-zinc-400 font-mono text-xs">H2 · {index + 1}</span>
 <input
 type="text"
 value={section.heading}
 onChange={(e) => update({ heading: e.target.value })}
 placeholder="Section heading"
 className="flex-1 px-3 py-2 text-base font-semibold text-ink bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 <button onClick={() => onMove(-1)} disabled={index === 0} className="text-zinc-400 hover:text-ink disabled:opacity-30 p-1" aria-label="Move up">
 <MoveUp className="w-4 h-4" />
 </button>
 <button onClick={() => onMove(1)} disabled={index === total - 1} className="text-zinc-400 hover:text-ink disabled:opacity-30 p-1" aria-label="Move down">
 <MoveDown className="w-4 h-4" />
 </button>
 <button onClick={onRemove} className="text-zinc-400 hover:text-rose-600 p-1" aria-label="Delete section">
 <Trash2 className="w-4 h-4" />
 </button>
 </div>
 <input
 type="text"
 value={section.purpose}
 onChange={(e) => update({ purpose: e.target.value })}
 placeholder="Purpose · what this section accomplishes"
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
 onChange={(e) => updateKeyPoint(i, e.target.value)}
 className="flex-1 px-3 py-1.5 text-sm bg-white border border-zinc-200 rounded-lg focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15"
 />
 <button onClick={() => removeKeyPoint(i)} className="text-zinc-400 hover:text-rose-600 p-1" aria-label="Remove key point">
 <XCircle className="w-3.5 h-3.5" />
 </button>
 </div>
 ))}
 </div>
 <button onClick={addKeyPoint} className="text-xs text-brand-600 hover:text-brand-700 mt-2 inline-flex items-center gap-1">
 <Plus className="w-3 h-3" /> Add key point
 </button>
 </div>
 <div className="grid sm:grid-cols-[1fr_auto] gap-2 pt-2 border-t border-zinc-100">
 <div>
 <div className="text-[10px] uppercase tracking-wider text-zinc-500 mb-1">Target keywords · comma-separated</div>
 <input
 type="text"
 value={section.targetKeywords.join(', ')}
 onChange={(e) => update({ targetKeywords: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
 placeholder="keyword 1, keyword 2"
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
