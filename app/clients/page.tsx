'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Header } from '@/components/Header';
import type { Client, DomainContext } from '@/lib/supabase';
import {
  Plus,
  Loader2,
  AlertTriangle,
  Building2,
  Globe,
  ArrowRight,
  Trash2,
  Check,
  Sparkles,
} from 'lucide-react';

export default function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);

  const loadClients = async () => {
    setLoading(true);
    try {
      const r = await fetch('/api/clients');
      const j = await r.json();
      if (j.error) throw new Error(j.error);
      setClients(j.clients || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadClients();
  }, []);

  const handleDelete = async (id: string, name: string) => {
    if (!confirm(`Delete ${name}? This will also delete all its knowledge base entries and content projects.`)) return;
    try {
      await fetch(`/api/clients/${id}`, { method: 'DELETE' });
      setClients((prev) => prev.filter((c) => c.id !== id));
    } catch {}
  };

  return (
    <div className="min-h-screen relative overflow-x-hidden">
      <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />

      <Header />

      <main className="relative max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-12 pb-24">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6 sm:mb-8">
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink mb-1">Clients</h1>
            <p className="text-sm text-zinc-600">
              Brand contexts you write for. Each client has its own knowledge base and content history.
            </p>
          </div>
          <button onClick={() => setShowAdd(true)} className="brand-button self-start sm:self-auto">
            <Plus className="w-4 h-4" /> Add client
          </button>
        </div>

        {error && (
          <div className="card border-rose-200 bg-rose-50 p-4 mb-6 flex items-center gap-2 text-sm text-rose-700">
            <AlertTriangle className="w-4 h-4" /> {error}
          </div>
        )}

        {loading ? (
          <div className="card p-12 text-center">
            <Loader2 className="w-6 h-6 text-brand-600 animate-spin mx-auto mb-3" />
            <p className="text-sm text-zinc-500">Loading clients…</p>
          </div>
        ) : clients.length === 0 ? (
          <div className="card p-12 text-center">
            <Building2 className="w-10 h-10 text-zinc-300 mx-auto mb-3" />
            <h3 className="text-base font-semibold text-ink mb-1">No clients yet</h3>
            <p className="text-sm text-zinc-500 mb-4">Add a client to start generating brand-aware content.</p>
            <button onClick={() => setShowAdd(true)} className="brand-button">
              <Plus className="w-4 h-4" /> Add your first client
            </button>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {clients.map((c) => (
              <ClientCard key={c.id} client={c} onDelete={() => handleDelete(c.id, c.name)} />
            ))}
          </div>
        )}
      </main>

      {showAdd && (
        <AddClientModal
          onClose={() => setShowAdd(false)}
          onAdded={(newClient) => {
            setClients((prev) => [newClient, ...prev]);
            setShowAdd(false);
          }}
        />
      )}
    </div>
  );
}

function ClientCard({ client, onDelete }: { client: Client; onDelete: () => void }) {
  const ctx = client.domain_context;
  return (
    <div className="card card-hover p-5 group flex flex-col">
      <div className="flex items-start justify-between gap-2 mb-3">
        <Link href={`/clients/${client.id}`} className="flex-1 min-w-0">
          <div className="font-semibold text-ink text-base truncate group-hover:text-brand-600 transition-colors">
            {ctx?.brandName || client.name}
          </div>
          <div className="text-xs text-zinc-500 truncate font-mono mt-0.5 flex items-center gap-1">
            <Globe className="w-3 h-3" /> {client.domain}
          </div>
        </Link>
        <button
          onClick={onDelete}
          className="text-zinc-300 hover:text-rose-600 transition-colors p-1 opacity-0 group-hover:opacity-100"
          aria-label="Delete client"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {ctx?.tagline && <p className="text-xs text-zinc-600 italic mb-3">{ctx.tagline}</p>}

      <div className="space-y-1.5 text-xs flex-1">
        {ctx?.industry && (
          <div className="flex gap-2">
            <span className="text-zinc-400 w-16 flex-shrink-0">Industry</span>
            <span className="text-zinc-700 line-clamp-1">{ctx.industry}</span>
          </div>
        )}
        {ctx?.audience && (
          <div className="flex gap-2">
            <span className="text-zinc-400 w-16 flex-shrink-0">Audience</span>
            <span className="text-zinc-700 line-clamp-1">{ctx.audience}</span>
          </div>
        )}
        {ctx?.toneOfVoice && (
          <div className="flex gap-2">
            <span className="text-zinc-400 w-16 flex-shrink-0">Voice</span>
            <span className="text-zinc-700 line-clamp-1">{ctx.toneOfVoice}</span>
          </div>
        )}
      </div>

      <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between gap-2">
        <Link href={`/clients/${client.id}`} className="text-xs text-zinc-500 hover:text-ink inline-flex items-center gap-1">
          Open KB
        </Link>
        <Link href={`/content?clientId=${client.id}`} className="text-xs text-brand-600 hover:text-brand-700 inline-flex items-center gap-1 font-medium">
          Generate content <ArrowRight className="w-3 h-3" />
        </Link>
      </div>
    </div>
  );
}

function AddClientModal({ onClose, onAdded }: { onClose: () => void; onAdded: (c: Client) => void }) {
  const [step, setStep] = useState<'input' | 'fetching' | 'review' | 'saving'>('input');
  const [name, setName] = useState('');
  const [domain, setDomain] = useState('');
  const [context, setContext] = useState<DomainContext | null>(null);
  const [error, setError] = useState('');

  const fetchContext = async () => {
    if (!name.trim() || !domain.trim()) {
      setError('Both name and domain are required');
      return;
    }
    setError('');
    setStep('fetching');
    try {
      const r = await fetch('/api/clients/preview-context', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: domain.trim() }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Fetch failed');
      setContext(j.context);
      setStep('review');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fetch failed');
      setStep('input');
    }
  };

  const saveClient = async () => {
    setError('');
    setStep('saving');
    try {
      const r = await fetch('/api/clients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), domain: domain.trim(), domain_context: context }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || 'Save failed');
      onAdded(j.client);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Save failed');
      setStep('review');
    }
  };

  const updateContext = (patch: Partial<DomainContext>) => {
    setContext((prev) => ({ ...(prev || {}), ...patch }));
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl border border-zinc-200 shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-6 border-b border-zinc-200">
          <h2 className="text-xl font-bold text-ink">Add a client</h2>
          <p className="text-xs text-zinc-500 mt-1">
            We'll fetch the brand's website and extract context. You can edit before saving.
          </p>
        </div>

        <div className="p-6 space-y-4">
          {(step === 'input' || step === 'fetching') && (
            <>
              <div>
                <label className="block text-sm font-medium text-zinc-800 mb-2">Client name</label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="GrowthByte"
                  disabled={step === 'fetching'}
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 disabled:opacity-50"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-zinc-800 mb-2">Domain</label>
                <input
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="growthbyte.ai"
                  disabled={step === 'fetching'}
                  className="w-full px-4 py-3 bg-white border border-zinc-200 rounded-xl text-ink placeholder:text-zinc-400 focus:outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15 disabled:opacity-50"
                />
              </div>
              {error && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
                  <AlertTriangle className="w-4 h-4" /> {error}
                </div>
              )}
              <button
                onClick={fetchContext}
                disabled={step === 'fetching'}
                className="brand-button w-full disabled:opacity-50"
              >
                {step === 'fetching' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Fetching website…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" /> Fetch brand context
                  </>
                )}
              </button>
              {step === 'fetching' && (
                <p className="text-xs text-zinc-500 text-center">Reading homepage and extracting brand info. ~10–20s.</p>
              )}
            </>
          )}

          {(step === 'review' || step === 'saving') && context && (
            <>
              <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3 text-xs text-brand-800 flex items-center gap-2">
                <Check className="w-4 h-4" /> Fetched from <span className="font-mono">{domain}</span>. Review and edit before saving.
              </div>

              <Field label="Brand name">
                <input
                  type="text"
                  value={context.brandName || ''}
                  onChange={(e) => updateContext({ brandName: e.target.value })}
                  className="modal-input"
                />
              </Field>
              <Field label="Tagline">
                <input
                  type="text"
                  value={context.tagline || ''}
                  onChange={(e) => updateContext({ tagline: e.target.value })}
                  className="modal-input"
                />
              </Field>
              <Field label="Industry">
                <input
                  type="text"
                  value={context.industry || ''}
                  onChange={(e) => updateContext({ industry: e.target.value })}
                  className="modal-input"
                />
              </Field>
              <Field label="Audience">
                <input
                  type="text"
                  value={context.audience || ''}
                  onChange={(e) => updateContext({ audience: e.target.value })}
                  className="modal-input"
                />
              </Field>
              <Field label="Tone of voice">
                <input
                  type="text"
                  value={context.toneOfVoice || ''}
                  onChange={(e) => updateContext({ toneOfVoice: e.target.value })}
                  className="modal-input"
                />
              </Field>
              <Field label="Products / services · comma-separated">
                <input
                  type="text"
                  value={(context.productsOrServices || []).join(', ')}
                  onChange={(e) => updateContext({ productsOrServices: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })}
                  className="modal-input"
                />
              </Field>

              {error && (
                <div className="flex items-center gap-2 px-4 py-3 rounded-xl border border-rose-200 bg-rose-50 text-sm text-rose-700">
                  <AlertTriangle className="w-4 h-4" /> {error}
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-2">
                <button onClick={() => setStep('input')} className="ghost-button">
                  ← Re-fetch
                </button>
                <button onClick={saveClient} disabled={step === 'saving'} className="brand-button disabled:opacity-50">
                  {step === 'saving' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  {step === 'saving' ? 'Saving…' : 'Save client'}
                </button>
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-zinc-200 flex justify-end">
          <button onClick={onClose} className="text-sm text-zinc-500 hover:text-ink">
            Cancel
          </button>
        </div>
      </div>

      <style jsx>{`
        :global(.modal-input) {
          width: 100%;
          padding: 0.625rem 0.875rem;
          background: white;
          border: 1px solid rgb(228 228 231);
          border-radius: 0.625rem;
          font-size: 0.875rem;
          color: rgb(11 11 11);
        }
        :global(.modal-input:focus) {
          outline: none;
          border-color: rgb(0 147 137);
          box-shadow: 0 0 0 2px rgba(0, 147, 137, 0.15);
        }
      `}</style>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium text-zinc-700 mb-1">{label}</label>
      {children}
    </div>
  );
}
