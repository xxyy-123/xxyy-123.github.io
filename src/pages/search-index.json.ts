import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { PROJECTS, SITE } from '@/data/site';
import type { SearchDoc } from '@/core/search';
const stripMd = (raw: string) => raw.replace(/```[\s\S]*?```/g, ' ').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/[#*_>`~-]/g, ' ').replace(/\s+/g, ' ').trim();
const STATIC: SearchDoc[] = [
  { title: '见微审题 · 裁图实验室', url: '/projects/demo/', content: '见微审题交互式裁框实验：感知亮度红笔批注、右侧截断扩框与混入邻题收紧下沿。', tags: ['Canvas', 'OCR', 'AI'], category: '实验室' },
  { title: 'agent-feedback-kit · 账本与门禁实验', url: '/projects/guard-demo/', content: '三幕真实对话剧场：体验追问不改规则、规划期暂停防误拦与账本防篡改。', tags: ['Node.js', '事件溯源', 'Hooks'], category: '实验室' },
  { title: '真题工坊 · 待核验与写入守卫实验', url: '/projects/exam-demo/', content: '待核验状态隔离不进错题本、交卷前荧光笔防剧透闸门与 6 项填空写入守卫演示。', tags: ['React', '状态机', '写入守卫'], category: '实验室' },
  { title: 'Pulse · 时间线样例', url: '/projects/timeline-demo/', content: '多身份语音时间线交互样例：O(1) 分桶索引、切换身份自动回到第 1 页与失败重试。', tags: ['状态机', '分页', '分桶索引'], category: '实验室' },
  { title: '工程验证展板', url: '/engineering/', content: '四大核心引擎百倍提速、31 项随机属性测试、16 项 Z3 形式化证明与 9 项构建产物门禁展板。', tags: ['Vitest', 'Z3', 'fast-check'], category: '工程' },
  { title: '关于小香鸭鸭', url: '/about/', content: `${SITE.role}，${SITE.headlineTop}${SITE.headlineAccent}，${SITE.lead}${SITE.status}`, tags: ['关于', '简历'], category: '页面' },
  { title: '文章归档', url: '/archives/', content: '按年份浏览小香鸭鸭的全部博客文章。', category: '页面' },
  { title: '全部标签', url: '/tags/', content: '按标签索引浏览博客内容。', category: '页面' },
  { title: '文章分类', url: '/categories/', content: '按文章分类浏览建站笔记与随笔。', category: '页面' },
];
export const GET: APIRoute = async () => {
  const posts = await getCollection('posts');
  const docs: SearchDoc[] = [...posts.map((p) => ({ title: p.data.title, url: `/${p.data.urlPath}/`, content: stripMd(`${p.data.excerpt} ${p.body ?? ''}`), tags: p.data.tags, category: p.data.category })), ...PROJECTS.map((p) => ({ title: p.title, url: `/projects/${p.id}/`, content: `${p.ownership} ${p.type} ${p.whatItDoes} ${p.summary} ${p.arch.map((a) => a.join(' ')).join(' ')} ${p.stories.map((s) => s.join(' ')).join(' ')} ${p.boundary}`, tags: p.tags, category: '作品' })), ...STATIC];
  return new Response(JSON.stringify(docs), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};