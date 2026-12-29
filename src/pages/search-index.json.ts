import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { PROJECTS, SITE } from '@/data/site';
import type { SearchDoc } from '@/core/search';
const stripMd = (raw: string) => raw.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*_>`~-]/g, ' ').replace(/\s+/g, ' ').trim();
const STATIC: SearchDoc[] = [
  { title: '见微审题 · 裁图实验室', url: '/projects/demo/', content: '见微审题交互式裁框实验：感知亮度红笔批注、右侧截断扩框与混入邻题收紧下沿。', tags: ['Canvas', 'OCR', 'AI'], category: '实验室' },
  { title: 'agent-feedback-kit · 三幕体验剧场', url: '/projects/guard-demo/', content: '三幕真实对话剧场：体验追问不改规则、讨论期暂停防误拦与顺序留痕防篡改。', tags: ['Node.js', '顺序留痕', 'Hooks'], category: '实验室' },
  { title: '真题工坊 · 判分与防错守卫实验', url: '/projects/exam-demo/', content: '待核验分区不进错题本、交卷前荧光笔防剧透闸门与 5 类填空防错校验（6 项测试）。', tags: ['React', '状态机', '写入守卫'], category: '实验室' },
  { title: 'Pulse · 时间线样例', url: '/projects/timeline-demo/', content: '多身份语音时间线交互样例：分桶索引、切换身份自动回到第 1 页与失败重试。', tags: ['状态机', '分页', '分桶索引'], category: '实验室' },
  { title: '建站幕后与体检报告', url: '/engineering/', content: '个人网站质检报告：4 项常用功能提速百倍、代码瘦身过半、12 个踩坑自动防线与 61 项上线前自动体检。', tags: ['建站', '体检', '提速'], category: '幕后' },
  { title: '关于小香鸭鸭 · 实习与联系', url: '/about/', content: `${SITE.role}，${SITE.headlineTop}${SITE.headlineAccent}，${SITE.lead}${SITE.status}`, tags: ['关于', '实习', '联系'], category: '页面' },
  { title: '文章归档', url: '/archives/', content: '按年份浏览小香鸭鸭的全部博客文章。', category: '页面' },
  { title: '全部标签', url: '/tags/', content: '按标签索引浏览博客内容。', category: '页面' },
  { title: '文章分类', url: '/categories/', content: '按文章分类浏览建站笔记与 AI 工程复盘。', category: '页面' },
];
export const GET: APIRoute = async () => {
  const posts = await getCollection('posts');
  const docs: SearchDoc[] = [...posts.map((p) => ({ title: p.data.title, url: `/${p.data.urlPath}/`, content: stripMd(`${p.data.excerpt} ${p.body ?? ''}`), tags: p.data.tags, category: p.data.category })), ...PROJECTS.map((p) => ({ title: p.title, url: `/projects/${p.id}/`, content: `${p.ownership} ${p.type} ${p.whatItDoes} ${p.summary} ${p.arch.map((a) => a.join(' ')).join(' ')} ${p.stories.map((s) => s.join(' ')).join(' ')} ${p.boundary}`, tags: p.tags, category: '作品' })), ...STATIC];
  return new Response(JSON.stringify(docs), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
