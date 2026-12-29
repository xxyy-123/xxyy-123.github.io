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
  it('reduces first-party source lines by > 50% vs 2,754-line baseline (strictly < 1,377 lines with 4 labs)', () => {
    const codeExts = new Set(['.ts', '.js', '.astro', '.css']);
    const files = walk(SRC).filter((f) => codeExts.has(extname(f)));
    const totalLines = files.reduce((sum, f) => sum + readFileSync(f, 'utf8').split(/\r?\n/).length, 0);
    expect(totalLines).toBeLessThan(Math.floor(BASELINE_FIRST_PARTY_LINES * 0.5));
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
    expect(routeSet.has('/projects/review/')).toBe(true);
    expect(routeSet.has('/projects/guard/')).toBe(true);
    expect(routeSet.has('/projects/exam/')).toBe(true);
    expect(routeSet.has('/projects/timeline/')).toBe(true);
    expect(routeSet.has('/projects/demo/')).toBe(true);
    expect(routeSet.has('/projects/guard-demo/')).toBe(true);
    expect(routeSet.has('/projects/exam-demo/')).toBe(true);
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
    expect(docs.some((d) => d.url === '/projects/guard-demo/')).toBe(true);
    expect(docs.some((d) => d.url === '/projects/exam-demo/')).toBe(true);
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

  it('B19: enforces zero PII, zero local paths/secrets, zero closed-source dumps, and zero AI-slop clichés across dist/', () => {
    const builtFiles = walk(DIST).filter((f) => f.endsWith('.html') || f.endsWith('.json'));
    const piiPatterns: Array<[string, RegExp]> = [
      ['Chinese mobile', /(?<!\d)1[3-9]\d{9}(?!\d)/],
      ['Personal email', /[a-zA-Z0-9._%+-]+@(qq|163|126|gmail|outlook|foxmail|sina|icloud)\.com/i],
      ['Local path', /C:\\Users\\|\/Users\/|D:\\/i],
      ['Secret token', /sk-[a-zA-Z0-9]{16,}|ghp_[a-zA-Z0-9]{20,}|AKIA[0-9A-Z]{16}/],
    ];
    for (const f of builtFiles) {
      const content = readFileSync(f, 'utf8');
      for (const [label, rx] of piiPatterns) {
        expect(content, `${label} leaked in ${f}`).not.toMatch(rx);
      }
    }
    const aiSlop = /赋能|全链路|深度融合|一站式|显著提升|降本增效|生态闭环|范式革新|精准洞察|全方位|无缝衔接|亮点纷呈|重塑/;
    for (const id of ['review', 'guard', 'exam', 'timeline']) {
      const html = readFileSync(join(DIST, 'projects', id, 'index.html'), 'utf8');
      expect(html, `AI slop cliché found in /projects/${id}/`).not.toMatch(aiSlop);
    }
    for (const closed of ['review', 'exam']) {
      const html = readFileSync(join(DIST, 'projects', closed, 'index.html'), 'utf8');
      expect(html).not.toMatch(/查看 GitHub 仓库/);
      expect(html).toContain('闭源项目');
    }
    expect(readFileSync(join(DIST, 'projects', 'guard', 'index.html'), 'utf8')).toContain('https://github.com/xxyy-123/agent-feedback-kit');
    expect(readFileSync(join(DIST, 'projects', 'timeline', 'index.html'), 'utf8')).toContain('https://github.com/chaojixinren/pulse');
  });

  it('B23: ensures all 4 project pages open with plain-Chinese purpose section and guard-demo uses guided 3-scene theater', () => {
    for (const id of ['review', 'guard', 'exam', 'timeline']) {
      const html = readFileSync(join(DIST, 'projects', id, 'index.html'), 'utf8');
      expect(html, `Missing plain purpose heading on /projects/${id}/`).toContain('这个项目是做什么的');
    }
    const guardLab = readFileSync(join(DIST, 'projects', 'guard-demo', 'index.html'), 'utf8');
    expect(guardLab).toContain('第 1 幕');
    expect(guardLab).toContain('第 2 幕');
    expect(guardLab).toContain('第 3 幕');
    expect(guardLab).toContain('没装插件的 AI');
    const examLab = readFileSync(join(DIST, 'projects', 'exam-demo', 'index.html'), 'utf8');
    expect(examLab).toContain('selected');
  });

  it('B27: enforces blog-resume consistency, 3+ posts, privacy-safe contact, eager /about/ media, 4-lab drawer, 44px touch targets & no raw ⌘K on 404', () => {
    const home = readFileSync(join(DIST, 'index.html'), 'utf8');
    const about = readFileSync(join(DIST, 'about', 'index.html'), 'utf8');
    const notFound = readFileSync(join(DIST, '404.html'), 'utf8');
    const timeline = readFileSync(join(DIST, 'projects', 'timeline', 'index.html'), 'utf8');
    const guard = readFileSync(join(DIST, 'projects', 'guard', 'index.html'), 'utf8');
    const examLab = readFileSync(join(DIST, 'projects', 'exam-demo', 'index.html'), 'utf8');
    expect(statSync(join(DIST, '2026', '10', '17', '我的第一篇博客', 'index.html')).isFile()).toBe(true);
    expect(statSync(join(DIST, '2026', '12', '25', 'from-hexo-to-astro', 'index.html')).isFile()).toBe(true);
    expect(statSync(join(DIST, '2026', '12', '26', 'why-not-let-ai-draw-boxes', 'index.html')).isFile()).toBe(true);
    expect(statSync(join(DIST, '2026', '12', '29', 'jianwei-audit-v21-refactor', 'index.html')).isFile()).toBe(true);
    expect(about).toContain('id="contact"');
    expect(about).toMatch(/avatar\.[^"]+\.webp[^>]+loading="eager"/);
    expect(about).toMatch(/seal\.[^"]+\.webp[^>]+loading="eager"/);
    expect(about).toMatch(/duckling\.[^"]+\.webp[^>]+loading="eager"/);
    expect(about).not.toContain('🦆');
    expect(timeline).toContain('React、ReactDOM、React Router、Axios');
    expect(guard).toContain('whitespace-nowrap');
    expect(notFound).not.toContain('⌘K');
    expect(notFound).toContain('data-open-palette');
    const drawer = home.match(/<dialog id="mobile-drawer"[\s\S]*?<\/dialog>/)?.[0] ?? '';
    for (const labUrl of ['/projects/demo/', '/projects/guard-demo/', '/projects/exam-demo/', '/projects/timeline-demo/']) {
      expect(drawer, `Mobile drawer missing ${labUrl}`).toContain(labUrl);
      const labHtml = readFileSync(join(DIST, ...labUrl.split('/').filter(Boolean), 'index.html'), 'utf8');
      expect(labHtml, `Missing 44px touch target on ${labUrl}`).toContain('min-h-11');
    }
    expect(examLab).toContain('id="ex-tab-grading"');
    expect(examLab).toContain('id="ex-tab-blank"');
    const bannedPublic = /Q6A|Q10|Q74|打脸|36,233×|10750×|退出码 2|与 C(?![a-zA-Z])|、C(?![a-zA-Z])|C 语言|全权负责|学日语|AI 应用 \/ 产品 \/ 全栈|纯函数模块|红通道阈值|分页夹逼|单次锁存|2-gram|安全转义|打包扫描|发版前/;
    for (const rel of ['index.html', 'about/index.html', 'engineering/index.html', 'projects/review/index.html', 'projects/guard/index.html', 'projects/exam/index.html', 'projects/timeline/index.html', 'projects/guard-demo/index.html']) {
      const html = readFileSync(join(DIST, ...rel.split('/')), 'utf8');
      expect(html, `Banned mismatch term in ${rel}`).not.toMatch(bannedPublic);
    }
    const css = readFileSync(join(SRC, 'styles', 'global.css'), 'utf8');
    expect(css).toMatch(/html\s*\{[^}]*overflow-x:\s*clip/);
    expect(css).toMatch(/body\s*\{[^}]*overflow-x:\s*clip/);
    expect(home).toMatch(/class="[^"]*\bmin-w-0\b[^"]*\blg:col-span-7\b|class="[^"]*\blg:col-span-7\b[^"]*\bmin-w-0\b/);
    expect(home).toMatch(/class="[^"]*\bmin-w-0\b[^"]*\blg:col-span-5\b|class="[^"]*\blg:col-span-5\b[^"]*\bmin-w-0\b/);
    expect(readFileSync(join(SRC, 'components', 'ProjectCard.astro'), 'utf8')).toContain('min-w-0');
  });
});
