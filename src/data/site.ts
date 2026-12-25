export interface ProjectGalleryItem { key: 'import' | 'pending' | 'guard'; caption: string; }
export interface ProjectItem {
  id: 'review' | 'guard' | 'exam' | 'timeline'; order: string; title: string;
  category: 'AI 应用' | '开发工具' | 'Web 应用' | '产品与前端'; type: string;
  tags: readonly string[]; cardIntro: string; summary: string; problem: string;
  role: string; approach: string; evidence: string; demo?: string; repo?: string;
  alt: string; gallery?: readonly ProjectGalleryItem[];
}

export const SITE = {
  title: '小香鸭鸭的博客', shortTitle: '小香鸭鸭', author: '小香鸭鸭', role: '计算机类本科生',
  headlineTop: '正在学习', headlineAccent: 'AI 应用开发',
  lead: '课余学习日语。用 Python / C 做教育类工具、Agent 类工具。',
  status: '正在寻找第一段开发实习，欢迎交流',
  url: 'https://xxyy-123.github.io', github: 'https://github.com/xxyy-123', githubHandle: 'xxyy-123',
  description: '小香鸭鸭的个人博客与作品集：计算机类本科生，专注 AI 应用与开发工具，课余学习日语。',
  licenseName: 'CC BY-NC-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
} as const;

export const NAV_ITEMS = [
  { label: '首页', href: '/' }, { label: '作品集', href: '/projects/' },
  { label: '归档', href: '/archives/' }, { label: '标签', href: '/tags/' },
  { label: '关于', href: '/about/' }, { label: '工程', href: '/engineering/' },
] as const;

export const PROJECTS: readonly ProjectItem[] = [
  {
    id: 'review', order: '01', title: '试卷复核助手', category: 'AI 应用', type: 'AI 应用 · 竞赛原型',
    tags: ['AgentArts', 'RapidOCR', 'Python'],
    cardIntro: '结合模型判断和本地裁框检查，找出漏掉的选项和混入的邻题。',
    summary: '模型说题目完整，本地程序却发现裁图里混入了下一题。如何决定是否放行？',
    problem: '把试卷拆成题库时，框太窄会漏掉选项，框太宽会带进下一题。只检查题干和选项是否齐全，会漏掉第二类错误。',
    role: '我在团队参赛中主导原型开发，把原页对照、裁框调整和二次检查拆成任务，使用 AI 编程工具生成和迭代主要代码。',
    approach: '第 10 题的选项都在，模型报告完整。本地程序却在裁框里发现第 11 题的题号，于是收紧下沿。这个案例由人工补传复查。演示中选择「02 混入邻题」即可体验。',
    evidence: '另一次第 10 题右侧截断的实测中，本地程序向右扩框 295 像素并自动上传，云端再次确认完整，约 18 秒。只有这一例完成无人补图的云端复测。下方演示在浏览器内裁切重绘样题，使用预设模型判断。',
    demo: '/projects/demo/', alt: '示意裁图中选项 D 落在右边界外',
  },
  {
    id: 'guard', order: '02', title: 'Agent 需求追踪工具', category: '开发工具', type: '开发工具 · 个人项目',
    tags: ['Node.js', 'Codex Hooks', 'Skills'],
    cardIntro: '记录用户改过的要求，恢复任务时保留有效约束，交付前提醒漏验项。',
    summary: '用户问「为什么不用组件库」，算同意引入依赖吗？长对话里，哪些要求还有效？',
    problem: '开发任务跨越多轮对话，模型可能把追问当成授权，或在恢复进度后沿用已经撤销的要求。',
    role: '我从自己使用 AI 编程的经历出发，设计需求追踪、进度恢复和失败复盘三个 Skill，借助 AI 实现命令行工具和会话钩子。',
    approach: '模型负责判断用户有没有改要求，程序记录明确的变更。用户只放开表格组件时，替换原来的组件限制，保留数据库限制。恢复时列出有效要求，结束前提示哪些还缺验收记录。',
    evidence: '在 Windows 上用 100 个独立进程依次更新进度，每次重新读取后，原始要求和来源都保留了。模拟会话也验证了漏验提醒。这项测试没有衡量模型判断追问的准确率。',
    repo: 'https://github.com/xxyy-123/agent-feedback-kit', alt: '允许表格组件后，数据库限制仍待核验',
    gallery: [{ key: 'guard', caption: '需求变更示例 · 旧规则留档，当前只需核对两项。' }],
  },
  {
    id: 'exam', order: '03', title: '错题复习工具', category: 'Web 应用', type: 'Web 应用 · 学习工具',
    tags: ['React', 'TypeScript', 'FastAPI'],
    cardIntro: '参考答案还没核验时，先保存作答，避免把未判分的题目算进错题。',
    summary: '学生提交了答案，参考答案还没核验。怎样保留这次练习，又避免把它算成错题？',
    problem: '导入试卷时可能只有题面，参考答案要稍后补齐。直接把学生的答案与空值比较，会让错题列表失真。',
    role: '我负责梳理从导入试卷到作答反馈的流程，安排 AI 编程工具实现和迭代功能。这里展示其中的待核验状态。',
    approach: '导入阶段允许稍后补答案。学生提交后先保存选择，明确提示暂未判分，仍可继续答题。程序填空题另有写入校验，候选答案缺空或编号跳号时拒绝写入，已核验答案保留。',
    evidence: '已有版本的隔离检查覆盖有效写入、已核验保护、少空、空白答案、编号跳号和学生字段过滤。六个合成用例通过，只验证相关函数。下图为历史移动网页局部，界面按钮仅供查看。',
    alt: '提交结果显示作答已保存，参考答案待设置，暂未判分',
    gallery: [{ key: 'import', caption: '01　导入时可稍后补传答案' }, { key: 'pending', caption: '02　作答已保存，等待核验' }],
  },
  {
    id: 'timeline', order: '04', title: '多身份语音时间线', category: '产品与前端', type: '产品与前端 · 协作项目',
    tags: ['PRD', 'React', 'TypeScript', 'README'],
    cardIntro: '我负责 PRD、前端和文档，让用户切换身份后能找到对应的录音。',
    summary: '翻到第 2 页，再筛选工作记录。明明有两条，为什么可能一条都看不到？',
    problem: '工作和家庭的语音记录混在一起，用户需要快速找回某个身份下的记录。如果筛选后仍停在旧页码，界面可能错误地显示空列表。',
    role: '我负责产品需求文档（PRD）、Web 前端、项目文档和 README。硬件采集、后端服务与模型识别属于项目整体方案。',
    approach: '切换身份或处理状态时回到第 1 页。没有匹配项就提示调整条件，加载失败则提供重试。README 介绍各模块与启动步骤，前端设计文档说明页面与实现。',
    evidence: '根据前端实现整理的验收示例：4 条记录，每页 2 条。第 2 页切到工作身份，应回到第 1 页看到 2 条工作记录。下方用虚构数据重制交互，未连接真实录音或云服务。',
    demo: '/projects/timeline-demo/', alt: '按工作身份筛选两条时间线记录',
  },
] as const;

export const PROJECT_CATEGORIES = ['全部', 'AI 应用', '开发工具', 'Web 应用', '产品与前端'] as const;
