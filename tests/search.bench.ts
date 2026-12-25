import { bench, describe } from 'vitest';
import { buildSearchIndex, searchDocs, searchIndexed, type SearchDoc } from '../src/core/search';

function buildCorpus(size: number): SearchDoc[] {
  const topics = [
    ['Astro 静态站点构建优化', '工程实践', ['Astro', 'Vite', 'CSS'], '使用静态站点生成和零客户端水合可以显著降低首屏负载，并把所有样式令牌收敛到单一配置中，避免多处硬编码导致暗色主题对比度回退。'],
    ['TypeScript 严格模式类型设计', '编程语言', ['TypeScript', '类型系统'], '通过判别联合类型和纯函数状态机把业务边界收口到核心模块，让交互逻辑脱离 DOM 依赖即可进行属性测试和形式化验证。'],
    ['FastAPI 后端接口幂等校验', '后端开发', ['Python', 'FastAPI', 'SQLite'], '在导入作业和批改记录时校验字段完整性，未核验参考答案的题目先保留学生提交结果，避免污染错题本统计口径。'],
    ['日语 N2 语法与听力复盘', '日语学习', ['日语', '学习记录'], '整理高频接续词与敬语表达，结合每天二十分钟的影子跟读练习巩固语感，把易错例句按主题归档便于周末复习。'],
    ['C 语言内存对齐与位运算', '计算机基础', ['C', '系统底层'], '按四字节边界对齐图像缓冲区后，可以利用无符号整数批量跳过纯白背景像素，同时保持端序无关与边界安全。'],
    ['Z3 SMT 求解器与循环不变式', '形式化方法', ['Z3', 'SMT', '验证'], '把分页边界、裁切中点分离和路径段匹配编码为线性整数与字符串约束，用反例模型复现历史缺陷并用不可满足证明新实现安全。'],
    ['WCAG 对比度与纸墨配色系统', '界面设计', ['WCAG', '配色', '无障碍'], '将装饰性古金与正文可读古金分离定义，确保浅色宣纸与深色墨绿表面上的全部文字和标签都稳定达到 4.5 比 1 以上。'],
    ['Node 命令行工具与会话钩子', '开发工具', ['Node.js', 'CLI', 'Skills'], '跨多轮对话追踪用户新增、替换与撤销的约束，在恢复进度时只保留当前有效规则，并在最终交付前提醒尚未核验的条目。'],
  ] as const;

  const docs: SearchDoc[] = [];
  for (let i = 0; i < size; i++) {
    const [baseTitle, category, tags, body] = topics[i % topics.length];
    const extra = `<p>第 ${i + 1} 篇工程记录：${body}</p><pre><code>npm run verify -- --batch=${i + 1}</code></pre><p>补充说明：记录模块 #${i + 1} 的构建耗时、边界用例、回归清单与性能基线数据，确保每次重构都能通过全量自动化校验。</p>`;
    docs.push({
      title: `${baseTitle} #${i + 1}`,
      url: `/notes/${i + 1}/`,
      category,
      tags: [...tags],
      content: extra,
    });
  }

  for (const idx of [17, 129, 284, 412]) {
    docs[idx] = {
      title: `试卷复核工作流与边界裁切实践 #${idx}`,
      url: `/projects/review-${idx}/`,
      category: 'AI 应用',
      tags: ['AgentArts', 'RapidOCR', 'Python'],
      content: `<p>试卷复核系统结合 AgentArts 模型判断与 RapidOCR 坐标信号，识别漏掉的选项和混入的邻题并自动调整裁框范围。</p><p>实测向右扩框 295 像素并完成云端复测，同时对红笔批注和半透明像素使用亮度混合判定。</p>`,
    };
  }

  for (const idx of [43, 198, 355, 471]) {
    docs[idx] = {
      title: `多身份语音时间线分页状态机 #${idx}`,
      url: `/projects/timeline-${idx}/`,
      category: '产品与前端',
      tags: ['PRD', 'React', 'TypeScript'],
      content: `<p>时间线分页在切换工作与家庭身份或处理状态时自动回到第 1 页，彻底避免停留在过期页码导致空列表或第 2 页共 1 页的异常。</p><p>配合随机动作序列模型检查验证 0 到 80 条数据的全部分区覆盖。</p>`,
    };
  }

  return docs;
}

const corpus = buildCorpus(500);
const searchIndex = buildSearchIndex(corpus);
const queries = ['试卷复核', '时间线分页', 'AgentArts'] as const;

for (const q of [...queries, 'RapidOCR 裁框', '不存在的词']) {
  const linear = searchDocs(corpus, q, 20);
  const indexed = searchIndexed(searchIndex, q, 20);
  if (JSON.stringify(linear) !== JSON.stringify(indexed)) {
    throw new Error(`Search benchmark parity mismatch for query: ${q}`);
  }
}

let sink = 0;

for (const q of queries) {
  describe(`search 500-doc corpus — query "${q}"`, () => {
    bench('searchDocs (linear regex scan)', () => {
      const hits = searchDocs(corpus, q, 20);
      sink ^= hits.length + (hits[0]?.score ?? 0);
    });

    bench('searchIndexed (2-gram inverted index)', () => {
      const hits = searchIndexed(searchIndex, q, 20);
      sink ^= hits.length + (hits[0]?.score ?? 0);
    });
  });
}

void sink;
