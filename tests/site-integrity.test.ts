import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const SRC = join(ROOT, 'src');
const DIST = join(ROOT, 'dist');
const BASELINE_FIRST_PARTY_LINES = 2754;

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}

describe('Site integrity, invariants I6-I7, image budget & code-reduction gates', () => {
  it('reduces first-party source lines by > 60% vs 2,754-line baseline (strictly < 1,100 lines)', () => {
    const codeExts = new Set(['.ts', '.js', '.astro', '.css']);
    const files = walk(SRC).filter((f) => codeExts.has(extname(f)));
    const totalLines = files.reduce((sum, f) => sum + readFileSync(f, 'utf8').split(/\r?\n/).length, 0);
    expect(totalLines).toBeLessThan(Math.min(1100, Math.floor(BASELINE_FIRST_PARTY_LINES * 0.4)));
  });

  it('B13: browser tab favicon and header brand mark use chibi icon while hero preserves original bg & avatar', () => {
    const home = readFileSync(join(DIST, 'index.html'), 'utf8');
    const headerMatch = home.match(/<header[\s\S]*?<\/header>/);
    expect(headerMatch).toBeTruthy();
    expect(headerMatch![0]).toMatch(/<img[^>]+brand-chibi[^>]+\.webp/);
    expect(home).toMatch(/<img[^>]+bg\.[^>]+\.webp/);
    expect(home).toMatch(/<img[^>]+avatar\.[^>]+\.webp/);
    expect(home).toContain('/img/favicon-64.png?v=3');
    expect(home).toContain('/img/favicon.ico?v=3');
    expect(statSync(join(DIST, 'img', 'favicon-64.png')).size).toBeGreaterThan(2000);
    expect(statSync(join(DIST, 'img', 'favicon.ico')).size).toBeGreaterThan(2000);
  });

  it('contains zero code comments across src/', () => {
    const codeExts = new Set(['.ts', '.js', '.astro', '.css']);
    const files = walk(SRC).filter((f) => codeExts.has(extname(f)));
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      expect(text, `HTML comment in ${f}`).not.toMatch(/<!--[\s\S]*?-->/);
      expect(text, `Block comment in ${f}`).not.toMatch(/\/\*[\s\S]*?\*\//);
      expect(text, `Line comment in ${f}`).not.toMatch(/(^|\s)\/\/\s/);
    }
  });

  it('I6 & B1: closed route graph — every internal link in dist/ resolves to a built file (zero 404s)', () => {
    const htmlFiles = walk(DIST).filter((f) => f.endsWith('.html'));
    expect(htmlFiles.length).toBeGreaterThanOrEqual(15);

    const routeSet = new Set<string>();
    for (const full of walk(DIST)) {
      const rel = '/' + full.slice(DIST.length + 1).replace(/\\/g, '/');
      routeSet.add(rel);
      routeSet.add(decodeURIComponent(rel));
      if (rel.endsWith('/index.html')) {
        const dir = rel.slice(0, -'index.html'.length);
        routeSet.add(dir);
        routeSet.add(decodeURIComponent(dir));
        if (dir.length > 1) {
          routeSet.add(dir.slice(0, -1));
          routeSet.add(decodeURIComponent(dir.slice(0, -1)));
        }
      }
    }

    expect(routeSet.has('/categories/')).toBe(true);
    expect(routeSet.has('/projects/timeline/')).toBe(true);
    expect(routeSet.has('/projects/timeline-demo/')).toBe(true);
    expect(routeSet.has('/projects/timeline.html')).toBe(true);
    expect(routeSet.has('/rss.xml')).toBe(true);
    expect(routeSet.has('/search-index.json')).toBe(true);

    const broken: string[] = [];
    for (const f of htmlFiles) {
      const html = readFileSync(f, 'utf8');
      for (const m of html.matchAll(/href="(\/[^"#?]*)"/g)) {
        const href = m[1];
        const decoded = decodeURIComponent(href);
        if (!routeSet.has(href) && !routeSet.has(decoded)) {
          broken.push(`${f.slice(DIST.length)} -> ${href}`);
        }
      }
    }
    expect(broken).toEqual([]);
  });

  it('I7: tag index and search index are consistent and free of default Hello World template', () => {
    const indexRaw = readFileSync(join(DIST, 'search-index.json'), 'utf8');
    const docs = JSON.parse(indexRaw) as Array<{ title: string; url: string; content: string }>;
    expect(docs.some((d) => d.title === 'Hello World')).toBe(false);
    expect(docs.some((d) => d.title === '我的第一篇博客')).toBe(true);
    expect(docs.some((d) => d.url === '/projects/demo/')).toBe(true);
    expect(docs.some((d) => d.url === '/projects/timeline-demo/')).toBe(true);
    expect(docs.some((d) => d.url === '/engineering/')).toBe(true);
    const tagPage = readFileSync(join(DIST, 'tags', '个人博客', 'index.html'), 'utf8');
    expect(tagPage).toContain('我的第一篇博客');
  });

  it('B11: ships optimized WebP images and eliminates unoptimized >180KB JPGs from dist/_astro', () => {
    const astroDir = join(DIST, '_astro');
    const assets = walk(astroDir);
    const webps = assets.filter((f) => f.endsWith('.webp'));
    expect(webps.length).toBeGreaterThanOrEqual(5);
    for (const img of webps) {
      expect(statSync(img).size, `Oversized image ${img}`).toBeLessThan(120_000);
    }
    const htmlFiles = walk(DIST).filter((f) => f.endsWith('.html'));
    for (const f of htmlFiles) {
      const html = readFileSync(f, 'utf8');
      for (const tag of html.matchAll(/<img\b[^>]*>/g)) {
        expect(tag[0], `Missing width on img in ${f}`).toMatch(/\bwidth=/);
        expect(tag[0], `Missing height on img in ${f}`).toMatch(/\bheight=/);
      }
    }
  });

  it('B18: guards gilded opening medallion, single-Escape palette, Song-dynasty ink margins, .nojekyll, RSS & sitemap', () => {
    const home = readFileSync(join(DIST, 'index.html'), 'utf8');
    const curtain = home.match(/<div id="opening-curtain"[\s\S]*?<\/div>\s*<script/)?.[0] ?? '';
    expect(curtain).toMatch(/brand-chibi\.[^"]+\.webp/);
    expect(curtain).not.toMatch(/seal\.[^"]+\.webp/);
    expect(curtain).toContain('orbit-spin');
    expect(home).toMatch(/id="cmd-input"[^>]+type="text"/);
    expect(home).toMatch(/margin-bamboo\.[^"]+\.webp/);
    expect(home).toMatch(/margin-plum\.[^"]+\.webp/);
    expect(home).toMatch(/margin-bamboo-dark\.[^"]+\.webp/);
    expect(home).toMatch(/margin-plum-dark\.[^"]+\.webp/);
    expect(readFileSync(join(DIST, 'rss.xml'), 'utf8')).toContain('我的第一篇博客');
    expect(readFileSync(join(DIST, 'sitemap-index.xml'), 'utf8')).toContain('<sitemapindex');
    expect(statSync(join(DIST, '.nojekyll')).isFile()).toBe(true);
  });
});
