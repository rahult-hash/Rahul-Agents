import { CompetitorSource } from './types';
import * as cheerio from 'cheerio';

export class CompetitorFetcher {
 async findCompetitors(topic: string, limit: number = 15, country?: string): Promise<CompetitorSource[]> {
 const serperKey = process.env.SERPER_API_KEY;
 const serpApiKey = process.env.SERPAPI_KEY;
 const gl = (country || '').toLowerCase().trim() || undefined;

 console.log(`[search] topic="${topic}" limit=${limit} country=${gl || 'worldwide'}`);

 if (serperKey) {
 const fromSerper = await this.searchSerper(topic, limit, serperKey, gl);
 if (fromSerper.length > 0) return fromSerper;
 console.warn('[search] Serper returned 0 results, trying next provider');
 }

 if (serpApiKey) {
 const fromSerpApi = await this.searchSerpApi(topic, limit, serpApiKey, gl);
 if (fromSerpApi.length > 0) return fromSerpApi;
 console.warn('[search] SerpAPI returned 0 results, falling back');
 }

 console.warn(
 '[search] No Google SERP API key configured (SERPER_API_KEY or SERPAPI_KEY). ' +
 'Falling back to direct Google scrape, which is blocked on most cloud IPs. ' +
 'Set SERPER_API_KEY for reliable Google results (free 2.5k/mo at https://serper.dev).'
 );
 const fromScrape = await this.searchGoogleScrape(topic, limit, gl);
 if (fromScrape.length > 0) return fromScrape;

 console.warn('[search] Google scrape returned 0, final fallback to DuckDuckGo');
 return this.searchDuckDuckGo(topic, limit);
 }

 private async searchSerper(topic: string, limit: number, apiKey: string, gl?: string): Promise<CompetitorSource[]> {
 try {
 const body: Record<string, unknown> = { q: topic, num: Math.min(limit, 20) };
 if (gl) {
 body.gl = gl;
 // Map common country codes to default language for that locale
 const hlMap: Record<string, string> = {
 us: 'en', gb: 'en', ca: 'en', au: 'en', nz: 'en', ie: 'en', za: 'en', sg: 'en',
 in: 'en', ae: 'en',
 de: 'de', at: 'de', ch: 'de',
 fr: 'fr', be: 'fr',
 es: 'es', mx: 'es', ar: 'es', co: 'es',
 it: 'it', nl: 'nl', pt: 'pt', br: 'pt',
 jp: 'ja', kr: 'ko', cn: 'zh-cn', tw: 'zh-tw',
 };
 body.hl = hlMap[gl] || 'en';
 }
 const response = await fetch('https://google.serper.dev/search', {
 method: 'POST',
 headers: {
 'X-API-KEY': apiKey,
 'Content-Type': 'application/json',
 },
 body: JSON.stringify(body),
 signal: AbortSignal.timeout(10000),
 });

 if (!response.ok) {
 console.error(`[search] Serper API error: ${response.status} ${response.statusText}`);
 return [];
 }

 const data = await response.json();
 const results = data?.organic || [];
 console.log(`[search] Serper returned ${results.length} organic results for "${topic}" (${gl || 'worldwide'})`);
 return results.slice(0, limit).map((r: any) => ({
 url: r.link,
 title: (r.title || '').trim(),
 snippet: (r.snippet || '').trim(),
 }));
 } catch (err) {
 console.error('[search] Serper search failed:', err);
 return [];
 }
 }

 private async searchSerpApi(topic: string, limit: number, apiKey: string, gl?: string): Promise<CompetitorSource[]> {
 try {
 const params = new URLSearchParams({
 engine: 'google',
 q: topic,
 num: String(Math.min(limit, 20)),
 api_key: apiKey,
 });
 if (gl) {
 params.set('gl', gl);
 params.set('hl', 'en');
 }
 const response = await fetch(`https://serpapi.com/search.json?${params.toString()}`, {
 signal: AbortSignal.timeout(10000),
 });

 if (!response.ok) {
 console.error(`[search] SerpAPI error: ${response.status}`);
 return [];
 }

 const data = await response.json();
 const results = data?.organic_results || [];
 return results.slice(0, limit).map((r: any) => ({
 url: r.link,
 title: (r.title || '').trim(),
 snippet: (r.snippet || '').trim(),
 }));
 } catch (err) {
 console.error('[search] SerpAPI search failed:', err);
 return [];
 }
 }

 private async searchDuckDuckGo(topic: string, limit: number): Promise<CompetitorSource[]> {
 try {
 const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(topic)}`;
 const response = await fetch(url, {
 headers: {
 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
 'Accept': 'text/html,application/xhtml+xml',
 'Accept-Language': 'en-US,en;q=0.9',
 },
 signal: AbortSignal.timeout(10000),
 });

 if (!response.ok) {
 console.error(`[search] DuckDuckGo error: ${response.status}`);
 return [];
 }

 const html = await response.text();
 const $ = cheerio.load(html);
 const competitors: CompetitorSource[] = [];

 $('.result').each((_, el) => {
 const $el = $(el);
 const rawHref = $el.find('a.result__a').first().attr('href') || '';
 const title = $el.find('a.result__a').first().text().trim();
 const snippet = $el.find('.result__snippet').first().text().trim();

 let resolvedUrl = rawHref;
 if (rawHref.startsWith('//duckduckgo.com/l/')) {
 try {
 const u = new URL('https:' + rawHref);
 const target = u.searchParams.get('uddg');
 if (target) resolvedUrl = decodeURIComponent(target);
 } catch {}
 } else if (rawHref.startsWith('/l/')) {
 try {
 const u = new URL('https://duckduckgo.com' + rawHref);
 const target = u.searchParams.get('uddg');
 if (target) resolvedUrl = decodeURIComponent(target);
 } catch {}
 }

 if (resolvedUrl && title && resolvedUrl.startsWith('http')) {
 competitors.push({ url: resolvedUrl, title, snippet });
 }
 });

 return competitors.slice(0, limit);
 } catch (err) {
 console.error('[search] DuckDuckGo scrape failed:', err);
 return [];
 }
 }

 private async searchGoogleScrape(topic: string, limit: number, gl?: string): Promise<CompetitorSource[]> {
 try {
 const glParam = gl ? `&gl=${encodeURIComponent(gl)}` : '';
 const searchUrl = `https://www.google.com/search?q=${encodeURIComponent(topic)}&num=${limit}${glParam}`;
 const response = await fetch(searchUrl, {
 headers: {
 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
 },
 signal: AbortSignal.timeout(10000),
 });

 if (!response.ok) return [];

 const html = await response.text();
 const $ = cheerio.load(html);
 const competitors: CompetitorSource[] = [];

 $('div.g').each((_, element) => {
 const $elem = $(element);
 const link = $elem.find('a').first().attr('href');
 const title = $elem.find('h3').first().text();
 const snippet = $elem.find('div.VwiC3b').first().text();

 if (link && title && link.startsWith('http')) {
 competitors.push({
 url: link,
 title: title.trim(),
 snippet: snippet.trim(),
 });
 }
 });

 return competitors.slice(0, limit);
 } catch {
 return [];
 }
 }

 async fetchContent(url: string, maxWords: number = 5000): Promise<string> {
 // Try HTTP fetch first (fast — works for most static + SSR sites)
 const html = await this.fetchHtml(url);
 if (html) {
 try {
 const article = extractArticle(html, maxWords);
 // If we got meaningful content, return it.
 // Otherwise (SPA returning empty shell), fall through to headless render.
 if (article.length >= 500) return article;
 console.log(`[extract] HTTP returned only ${article.length} chars for ${url}, falling back to headless render`);
 } catch (err) {
 console.error(`[extract] Failed to parse content from ${url}:`, err);
 }
 }

 // Headless Chrome fallback for JavaScript-rendered SPAs
 return await this.fetchViaHeadless(url, maxWords);
 }

 /**
 * Render a JS-rendered site via headless Chrome and extract readable text.
 * Auto-selects the right Chrome:
 *   - Local dev: system Chrome (fast, large binary already present)
 *   - Vercel / Lambda: @sparticuz/chromium (bundled, serverless-safe)
 * Slower (~3-10s per page) but works for SPAs. Falls back to '' gracefully.
 */
 private async fetchViaHeadless(url: string, maxWords: number): Promise<string> {
 let browser: any = null;
 try {
 const puppeteer = (await import('puppeteer-core')).default;
 const launchOpts = await this.resolveBrowserLaunchOptions();
 if (!launchOpts) {
 console.warn('[headless] No Chrome available (local Chrome missing AND @sparticuz/chromium failed). Skipping JS render.');
 return '';
 }

 browser = await puppeteer.launch(launchOpts);

 const page = await browser.newPage();
 await page.setUserAgent(
 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
 );
 await page.setViewport({ width: 1280, height: 800 });

 await page.goto(url, { waitUntil: 'networkidle2', timeout: 25000 });
 // Some sites hydrate slowly — give them a moment
 await new Promise((r) => setTimeout(r, 1500));

 const text: string = await page.evaluate(() => {
 ['nav', 'footer', 'header', 'script', 'style', 'aside', 'noscript', '[role="navigation"]', '[role="banner"]', '[role="contentinfo"]']
 .forEach((sel) => document.querySelectorAll(sel).forEach((el) => el.remove()));
 return (document.body && (document.body as HTMLElement).innerText) || '';
 });

 const words = text.replace(/\s+/g, ' ').trim().split(' ').slice(0, maxWords);
 const result = words.join(' ');
 console.log(`[headless] Extracted ${result.length} chars from ${url}`);
 return result;
 } catch (err) {
 console.warn(`[headless] Render failed for ${url}: ${(err as Error).message}`);
 return '';
 } finally {
 if (browser) {
 try { await browser.close(); } catch {}
 }
 }
 }

 /**
 * Pick the right Chrome based on environment:
 *  - Serverless (Vercel/Lambda): use @sparticuz/chromium bundled binary
 *  - Local: use system Chrome (much faster)
 * Returns null if neither is available.
 */
 private async resolveBrowserLaunchOptions(): Promise<Record<string, unknown> | null> {
 const isServerless = !!(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.AWS_EXECUTION_ENV);

 if (isServerless) {
 try {
 const chromium: any = (await import('@sparticuz/chromium')).default;
 return {
 args: [...chromium.args, '--no-sandbox', '--disable-setuid-sandbox'],
 defaultViewport: chromium.defaultViewport,
 executablePath: await chromium.executablePath(),
 headless: chromium.headless,
 };
 } catch (err) {
 console.warn('[headless] @sparticuz/chromium failed to load on serverless:', (err as Error).message);
 return null;
 }
 }

 // Local: try common Chrome locations
 const fs = await import('fs');
 const candidates = [
 process.env.CHROME_PATH,
 '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
 '/Applications/Chromium.app/Contents/MacOS/Chromium',
 '/usr/bin/google-chrome',
 '/usr/bin/chromium',
 '/usr/bin/chromium-browser',
 ].filter(Boolean) as string[];

 const executablePath = candidates.find((p) => {
 try { return fs.existsSync(p); } catch { return false; }
 });

 if (!executablePath) {
 // Last resort on local: try @sparticuz too (works but slower than system Chrome)
 try {
 const chromium: any = (await import('@sparticuz/chromium')).default;
 return {
 args: [...chromium.args, '--no-sandbox'],
 defaultViewport: chromium.defaultViewport,
 executablePath: await chromium.executablePath(),
 headless: chromium.headless,
 };
 } catch {
 return null;
 }
 }

 return {
 executablePath,
 headless: 'new',
 args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage'],
 };
 }

 private async fetchHtml(url: string): Promise<string> {
 // Browser-realistic header sets. Try Safari first, then Chrome, then a mobile UA.
 const headerSets: Record<string, string>[] = [
 {
 'User-Agent':
 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15',
 Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
 'Accept-Language': 'en-US,en;q=0.9',
 'Accept-Encoding': 'gzip, deflate, br',
 Referer: 'https://www.google.com/',
 'Sec-Fetch-Site': 'cross-site',
 'Sec-Fetch-Mode': 'navigate',
 'Sec-Fetch-User': '?1',
 'Sec-Fetch-Dest': 'document',
 'Upgrade-Insecure-Requests': '1',
 },
 {
 'User-Agent':
 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
 Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
 'Accept-Language': 'en-US,en;q=0.9',
 Referer: 'https://www.google.com/',
 'Upgrade-Insecure-Requests': '1',
 },
 {
 'User-Agent':
 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
 Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
 'Accept-Language': 'en-US,en;q=0.9',
 },
 ];

 for (let i = 0; i < headerSets.length; i++) {
 try {
 const response = await fetch(url, {
 headers: headerSets[i],
 redirect: 'follow',
 signal: AbortSignal.timeout(12000),
 });

 if (response.ok) {
 const ct = response.headers.get('content-type') || '';
 if (!ct.includes('html') && !ct.includes('xml') && ct.length > 0) {
 console.warn(`[fetch] ${url} returned non-HTML content-type: ${ct}`);
 return '';
 }
 const html = await response.text();
 if (html && html.length > 500) return html;
 console.warn(`[fetch] ${url} returned short body (${html.length} chars) on attempt ${i + 1}`);
 } else if (response.status === 403 || response.status === 429 || response.status === 503) {
 // worth retrying with a different UA
 console.warn(`[fetch] ${url} → ${response.status} on attempt ${i + 1}, trying next UA`);
 continue;
 } else {
 console.warn(`[fetch] ${url} → ${response.status}`);
 return '';
 }
 } catch (err) {
 console.warn(`[fetch] ${url} attempt ${i + 1} threw:`, (err as Error).message);
 }
 }
 return '';
 }

 async enrichCompetitors(competitors: CompetitorSource[]): Promise<CompetitorSource[]> {
 const enriched = await Promise.all(
 competitors.map(async (comp) => {
 const content = await this.fetchContent(comp.url);
 return { ...comp, content };
 })
 );

 return enriched.filter(c => c.content && c.content.length > 500);
 }
}

/**
 * Smart article extractor.
 * Strategy:
 * 1. Strip obvious boilerplate (nav, ads, share buttons, cookie banners, comments, related posts).
 * 2. Score candidate containers by paragraph density and link ratio.
 * 3. Pick the best container.
 * 4. Walk it and emit structured markdown-ish text (headings, paragraphs, lists preserved).
 */
function extractArticle(html: string, maxWords: number): string {
 const $ = cheerio.load(html);

 // 1. Strip universal noise
 $('script, style, noscript, iframe, svg, link, meta').remove();
 $(
 'nav, footer, header, aside, form, button, [role="navigation"], [role="banner"], [role="contentinfo"], [role="search"], [aria-hidden="true"]'
 ).remove();
 $(
 [
 '.nav', '.navbar', '.navigation', '.menu', '.header', '.footer',
 '.sidebar', '.side-bar', '.aside', '.widget', '.widgets',
 '.cookie', '.cookies', '.cookie-banner', '.gdpr', '.consent',
 '.ad', '.ads', '.advert', '.advertisement', '.sponsored', '.promo', '.promotion',
 '.share', '.social', '.social-share', '.share-buttons', '.sharing',
 '.related', '.related-posts', '.recommended', '.recommendations', '.more-stories', '.more-articles',
 '.comments', '.comment', '.disqus', '.giscus',
 '.subscribe', '.newsletter', '.signup', '.cta', '.popup', '.modal',
 '.author-box', '.author-bio', '.byline-extra', '.meta-info',
 '.breadcrumb', '.breadcrumbs', '.pagination', '.pager',
 '.toolbar', '.utility', '.skip-link',
 ].join(', ')
 ).remove();

 // 2. Score candidate containers
 const candidateSelectors = [
 'article',
 '[role="main"]',
 'main',
 '[itemprop="articleBody"]',
 '.article-body',
 '.post-body',
 '.post-content',
 '.entry-content',
 '.article-content',
 '.story-body',
 '.content-body',
 '.blog-post',
 '.markdown-body',
 'main article',
 ];

 const scored: Array<{ el: cheerio.Cheerio<any>; score: number }> = [];

 for (const sel of candidateSelectors) {
 $(sel).each((_, el) => {
 const $el = $(el);
 const score = scoreContainer($, $el);
 if (score > 0) scored.push({ el: $el, score });
 });
 }

 // Fallback candidate: <body>
 if (scored.length === 0) {
 const body = $('body');
 if (body.length) scored.push({ el: body, score: scoreContainer($, body) });
 }

 if (scored.length === 0) return '';

 scored.sort((a, b) => b.score - a.score);
 const best = scored[0].el;

 // 3. Walk and emit structured text
 const out: string[] = [];
 collectStructured($, best, out);

 let text = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();

 // Cap by words
 const words = text.split(/\s+/);
 if (words.length > maxWords) {
 text = words.slice(0, maxWords).join(' ');
 }

 return text;
}

function scoreContainer(
 $: cheerio.CheerioAPI,
 $el: cheerio.Cheerio<any>
): number {
 const text = ($el.text() || '').replace(/\s+/g, ' ').trim();
 if (text.length < 200) return 0;

 const paragraphs = $el.find('p');
 const paragraphText = paragraphs
 .map((_, p) => ($(p as any).text() || '').length)
 .get()
 .reduce((a, b) => a + b, 0);

 const links = $el.find('a').length;
 const linkText = $el
 .find('a')
 .map((_, a) => ($(a as any).text() || '').length)
 .get()
 .reduce((a, b) => a + b, 0);

 const linkDensity = text.length > 0 ? linkText / text.length : 0;

 // Heavy weight on paragraph text; heavy penalty for link-dense containers
 let score = paragraphText * 1.0;
 score += paragraphs.length * 25;
 score -= links * 5;
 score *= 1 - Math.min(0.8, linkDensity);

 return Math.max(0, score);
}

function collectStructured(
 $: cheerio.CheerioAPI,
 $root: cheerio.Cheerio<any>,
 out: string[]
): void {
 const seen = new Set<any>();
 // Walk in document order
 $root.find('h1, h2, h3, h4, h5, h6, p, li, blockquote, pre').each((_, el) => {
 if (seen.has(el)) return;
 seen.add(el);
 const $el = $(el as any);
 const tag = (el as any).tagName?.toLowerCase?.() || (el as any).name?.toLowerCase?.() || '';
 const raw = ($el.text() || '').replace(/\s+/g, ' ').trim();
 if (!raw || raw.length < 3) return;

 if (tag === 'h1') out.push(`\n# ${raw}\n`);
 else if (tag === 'h2') out.push(`\n## ${raw}\n`);
 else if (tag === 'h3') out.push(`\n### ${raw}\n`);
 else if (tag === 'h4' || tag === 'h5' || tag === 'h6') out.push(`\n#### ${raw}\n`);
 else if (tag === 'li') out.push(`- ${raw}`);
 else if (tag === 'blockquote') out.push(`> ${raw}`);
 else if (tag === 'pre') out.push(raw);
 else out.push(raw);
 });

 // If no semantic elements found, fall back to all text
 if (out.length === 0) {
 const raw = ($root.text() || '').replace(/\s+/g, ' ').trim();
 if (raw) out.push(raw);
 }
}
