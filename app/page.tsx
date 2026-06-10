'use client';

import Link from 'next/link';
import { Header } from '@/components/Header';
import { Search, Sparkles, ArrowRight, Globe, FileText, Users } from 'lucide-react';

export default function Home() {
  return (
    <div className="min-h-screen relative">
      <div className="absolute inset-0 grid-bg opacity-60 pointer-events-none [mask-image:radial-gradient(ellipse_at_top,black,transparent_75%)]" />
      <Header />

      <main className="relative max-w-5xl mx-auto px-6 py-16">
        <div className="text-center max-w-2xl mx-auto mb-12">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-zinc-200 bg-white text-[11px] uppercase tracking-wider text-zinc-600 mb-6">
            <Sparkles className="w-3 h-3 text-brand-600" />
            GrowthByte · Content Gain
          </div>
          <h1 className="text-4xl sm:text-5xl font-semibold tracking-tight mb-4 glow-text">
            Choose your tool
          </h1>
          <p className="text-zinc-600 text-lg leading-relaxed">
            Audit existing content against Google's top results, or generate new brand-aware articles from scratch.
          </p>
        </div>

        <div className="grid md:grid-cols-2 gap-6">
          {/* Info Gain card */}
          <Link
            href="/info"
            className="card card-hover p-8 group relative overflow-hidden"
          >
            <div className="absolute -top-12 -right-12 w-40 h-40 bg-brand-500/5 rounded-full group-hover:bg-brand-500/10 transition-colors" />
            <div className="relative">
              <div className="w-12 h-12 rounded-xl bg-brand-500 flex items-center justify-center shadow-sm shadow-brand-600/30 mb-4">
                <Search className="w-6 h-6 text-white" strokeWidth={2} />
              </div>
              <h2 className="text-xl font-bold text-ink mb-2">Info Gain Analyzer</h2>
              <p className="text-sm text-zinc-600 leading-relaxed mb-6">
                Paste an article or URL. We fetch the top of Google for your topic and score your content across 6 dimensions:
                information gain, keyword placement, humanization, depth, readability, SEO. Get a detailed editorial critique.
              </p>
              <div className="flex flex-wrap gap-2 mb-6">
                <Feature>6 score dimensions</Feature>
                <Feature>Competitor extraction</Feature>
                <Feature>Information-gain detection</Feature>
                <Feature>Inline rewrite</Feature>
              </div>
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand-600 group-hover:text-brand-700 transition-colors">
                Open Info Gain <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          </Link>

          {/* Content Creation card */}
          <Link
            href="/clients"
            className="card card-hover p-8 group relative overflow-hidden"
          >
            <div className="absolute -top-12 -right-12 w-40 h-40 bg-accent-500/5 rounded-full group-hover:bg-accent-500/10 transition-colors" />
            <div className="relative">
              <div className="w-12 h-12 rounded-xl bg-accent-500 flex items-center justify-center shadow-sm shadow-accent-600/30 mb-4">
                <FileText className="w-6 h-6 text-white" strokeWidth={2} />
              </div>
              <h2 className="text-xl font-bold text-ink mb-2">Content Creation</h2>
              <p className="text-sm text-zinc-600 leading-relaxed mb-6">
                Manage clients with their brand context and knowledge base. Generate full SEO articles that match each
                client's voice, using competitor research and the human-style guide.
              </p>
              <div className="flex flex-wrap gap-2 mb-6">
                <Feature>Per-client KB</Feature>
                <Feature>.docx, .pdf, .csv, .xlsx upload</Feature>
                <Feature>SEO outline editor</Feature>
                <Feature>Full article generation</Feature>
              </div>
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-accent-600 group-hover:text-accent-700 transition-colors">
                Open clients <ArrowRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
              </div>
            </div>
          </Link>
        </div>

        <div className="mt-8 text-center text-xs text-zinc-500">
          Need help getting started? Pick a tool above. You can switch any time from the top nav.
        </div>
      </main>
    </div>
  );
}

function Feature({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-[11px] font-medium px-2.5 py-1 rounded-full border border-zinc-200 bg-zinc-50 text-zinc-700">
      {children}
    </span>
  );
}
