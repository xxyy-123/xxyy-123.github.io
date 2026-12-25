import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { PROJECTS, SITE } from '@/data/site';
import type { SearchDoc } from '@/core/search';
const stripMd = (raw: string) => raw.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*_>`~-]/g, ' ').replace(/\s+/g, ' ').trim();
const STATIC: SearchDoc[] = [
  { title: '裁图复核实验室', url: '/projects/demo/', content: '试卷复核助手交互式裁框实验：模拟右侧截断扩框补图与混入邻题收紧下沿。', tags: ['Canvas', 'OCR', 'AI'], category: '实验室' },
  { title: '多身份时间线 · 交互样例', url: '/projects/timeline-demo/', content: '多身份语音时间线交互样例：切换身份与状态自动回到第 1 页，含失败重试与不变量监视。', tags: ['状态机', '分页', '交互'], category: '实验室' },
  { title: '工程验证展板', url: '/engineering/', content: '双核心引擎百倍提速、15 项随机属性测试与 12 项 Z3 形式化证明展板。', tags: ['Vitest', 'Z3', 'fast-check'], category: '工程' },
  { title: '关于小香鸭鸭', url: '/about/', content: `${SITE.role}，${SITE.headlineTop}${SITE.headlineAccent}，${SITE.lead}${SITE.status}`, tags: ['关于', '简历'], category: '页面' },
  { title: '文章归档', url: '/archives/', content: '按年份浏览小香鸭鸭的全部博客文章。', category: '页面' },
  { title: '全部标签', url: '/tags/', content: '按标签索引浏览博客内容。', category: '页面' },
  { title: '文章分类', url: '/categories/', content: '按文章分类浏览建站笔记与随笔。', category: '页面' },
];
export const GET: APIRoute = async () => {
  const posts = await getCollection('posts');
  const docs: SearchDoc[] = [...posts.map((p) => ({ title: p.data.title, url: `/${p.data.urlPath}/`, content: stripMd(`${p.data.excerpt} ${p.body ?? ''}`), tags: p.data.tags, category: p.data.category })), ...PROJECTS.map((p) => ({ title: p.title, url: `/projects/${p.id}/`, content: `${p.type} ${p.summary} ${p.problem} ${p.role} ${p.approach} ${p.evidence}`, tags: p.tags, category: '作品' })), ...STATIC];
  return new Response(JSON.stringify(docs), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};