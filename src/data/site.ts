export interface ProjectGalleryItem { key: 'import' | 'pending' | 'guard'; caption: string; }
export type Triplet = readonly [string, string, string];
export interface ProjectItem {
  id: 'review' | 'guard' | 'exam' | 'timeline'; order: string; title: string;
  category: 'AI 应用' | '开发工具' | 'Web 应用' | '产品与前端'; type: string;
  ownership: string; closedSource?: boolean; tags: readonly string[]; cardIntro: string; summary: string;
  metrics: readonly Triplet[]; arch: readonly Triplet[]; stories: readonly (readonly [string, string])[];
  boundary: string; demo?: string; repo?: string; alt: string; gallery?: readonly ProjectGalleryItem[];
}
export const SITE = {
  title: '小香鸭鸭的博客', shortTitle: '小香鸭鸭', author: '小香鸭鸭', role: '计算机类本科生',
  headlineTop: '正在学习', headlineAccent: 'AI 应用开发',
  lead: '用 Python、TypeScript / Node.js 与 C 做教育类 AI 应用、Agent 工具和轻量前端，课余学日语。',
  status: '正在寻找第一段开发实习，欢迎交流',
  url: 'https://xxyy-123.github.io', github: 'https://github.com/xxyy-123', githubHandle: 'xxyy-123',
  description: '小香鸭鸭的个人博客与作品集：计算机类本科生，专注 AI 应用与开发工具，课余学习日语。',
  licenseName: 'CC BY-NC-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/',
} as const;
export const NAV_ITEMS = [{ label: '首页', href: '/' }, { label: '作品集', href: '/projects/' }, { label: '归档', href: '/archives/' }, { label: '标签', href: '/tags/' }, { label: '关于', href: '/about/' }, { label: '工程', href: '/engineering/' }] as const;
export const PROJECTS: readonly ProjectItem[] = [
  {
    id: 'review', order: '01', title: '见微审题', category: 'AI 应用', type: 'AI 应用 · 试卷核查与题库',
    ownership: '全权负责 · 端到端', closedSource: true, tags: ['Python', 'RapidOCR', 'AgentArts', '多模态复核'],
    cardIntro: '大模型对照原页找缺项、本地几何扫描拦邻题，把试卷切题做成「先保题面、后采纳答案」的双保险。',
    summary: '扫描卷自动切题有两个坑：只靠本地规则容易漏掉靠边选项，只信大模型又常把下一题一起放行。我把两者拆工互相兜底，并规定没经老师确认绝不往题库写正式答案。',
    metrics: [['4/12 → 10/12', '打乱盲测缺损检出', '24 张打乱对照图 · 0/12 误报'], ['0.80 → 0.93', '模糊扫描切题重合度', '57 题降质基准 · 14 题主动拒识 · 0 危险放行'], ['92.0% → 99.7%', '50 题基线完整率', '同批无标记题误报 4/13 → 0/13']],
    arch: [
      ['01', '本地几何初裁', 'RapidOCR 提取文字行框，排查贴边 <=6px 墨迹与下一题题号，并拼接跨页续题。'], ['02', '云端对照原页复核', '华为云 AgentArts（智果）多模态对照原页判完整性，输出六字段依据，绝不解题也不脑补缺字。'],
      ['03', '本地否决与扩框重裁', '模型放行但底边含下一题题号时本地直接否决；扩框重裁后带上新图哈希复查，确认缺项已补齐。'], ['04', '双态人工定稿', '确认题面时仍锁死「不写入正式答案」；只有老师显式采纳的答案才进入教师版答案附录。'],
    ],
    stories: [
      ['为什么放弃让模型直接画框？', '一开始试过 4 字段定位提示词，让模型同时判断缺损和吐坐标，结果 7 道题全偏，有一次卡了 56 秒还输出一篇英文分析。我干脆把边界劈开：华为云 AgentArts（智果）只负责看原页回答「有没有少字/少选项」，几何裁切、贴边检测和邻题题号全交给本地确定性代码。'],
      ['Q6A 漏 D 项与本地反杀 Q10', '有道手写题（Q6A）连括号里的 B 都认对了，右边界却恰好切在白边上把选项 D 漏在外面，裁框重合度（IoU）只剩 0.615，贴边规则完全没报警，靠云端原页对照才抓出来；反过来第 10 题选项齐全模型判通过，本地却在底边扫出第 11 题题号直接拦截。两边互相兜底才算稳。'],
      ['Q74 题内答案熔断与真实边界', '遇到紧挨第（2）问写着「解：-2」的版面，直接整行切会误伤题干，干脆熔断交老师手工划。另在 Q10 右侧截断时跑通了扩框 +295px 后带新图哈希自动重传复查（约 18 秒消掉 3/3 缺陷），也用 29 页真卷导出了 36 页学生卷与 37 页教师卷。'],
    ],
    boundary: '本人独立负责整套方案设计、代码落地与评测闭环；自动重传云端闭环实测仅覆盖 Q10 单例，12 题操作步数 41→26 步（拖拽 14→0）来自浏览器脚本对照，尚未做真实教师计时实验。',
    demo: '/projects/demo/', alt: '示意裁图中选项 D 落在右边界外',
  },
  {
    id: 'guard', order: '02', title: 'agent-feedback-kit', category: '开发工具', type: '开源 Agent Skill 工具包',
    ownership: '个人开源 · MIT', tags: ['Node.js', '事件溯源', 'Hooks', '6-Way CI'],
    cardIntro: '给 AI 编程加防篡改事件账本与 4 款工具门禁，跨轮压缩不丢红线，并凭 20 场 A/B 数据补出规划期暂停机制。',
    summary: '对话拉长、上下文一压缩，AI 经常把「为什么不用组件库」当成授权，或者把早先「别动数据库」的红线忘得一干二净。我给它造了本防篡改的事件账本，还做了 20 场 A/B 对照把自己打醒了一次。',
    metrics: [['6/10 → 0/2', '规划轮次误拦次数', '加 hold/resume 后重任务复测 2 场均为 0 误拦'], ['2.0–2.6× → 1.38–1.49×', '耗时开销回落', '5 轮初测对照 vs 10 轮多模块复测实测区间'], ['0 依赖 · 6-CI', '跨平台确定性内核', '138 行 guard + 41 行 hook · 3 系统 × Node 20/24']],
    arch: [
      ['01', '只追加事件账本', '11 种操作写入 history[]，每次读取重放整条历史做深比较，篡改或损坏直接退出码 2 拦截。'], ['02', '跨平台原子落盘', '用系统原子建目录抢锁 + 独占临时文件写入 + 原子替换，100 个独立进程连跑中文空格路径不丢规则。'],
      ['03', '4 款工具安全钩子', '适配 Codex/DeepSeek/Antigravity/Claude Code；命令白名单直启禁 shell、10 秒杀进程树，工具异常自动放行不卡死对话。'], ['04', '三层防循环与动态预算', '用续跑标记、轮次上限与单次锁存堵死死循环；按规则数均分 2100 字摘要，2000 字噪声下不丢红线。'],
    ],
    stories: [
      ['为什么不用普通 JSON 覆盖？', '早期直接改 JSON 字段，上下文切几轮后根本分不清某条规则是被用户明确替换了，还是被模型顺手删掉了。改成事件溯源账本后，问「为什么不用组件库」绝不改规则状态，只有明确说「放开表格组件」才会归档旧规则并清零新规则的验收证据。'],
      ['20 场 A/B 评测里的诚实打脸', '搭完独立评测集后，10 组配对（20 场）对照显示强模型在 5 轮短任务上本来就能 10/10 打平（虽然代码+测试拆文件规范度高了 40 个百分点），更扎眼的是 Stop 钩子在 60% 的规划讨论轮次里误拦截，还拖慢了 2.0–2.6 倍耗时。'],
      ['加出 hold/resume 才算真正能用', '顺着这份打脸数据，我补了 hold/resume 机制——方案讨论期先挂起催验，一旦进入 verify 自动清掉 hold。在 10 轮多模块重任务上复测 2 场均为 0 误拦，耗时开销压回 1.38–1.49 倍，也老实写清了工具只适合跨阶段长任务、压缩恢复与弱模型场景。'],
    ],
    boundary: '个人从零设计并开源（MIT），含 context-guard / context-checkpoint / failure-review 三套 Skill；评测明确指出它在短而未压缩的强模型任务上无额外收益，仅在真实压缩、跨会话交接和需要证据审计时值回票价。',
    demo: '/projects/guard-demo/', repo: 'https://github.com/xxyy-123/agent-feedback-kit', alt: '允许表格组件后，数据库限制仍待核验',
    gallery: [{ key: 'guard', caption: '需求变更示例 · 旧规则留档，当前只需核对两项。' }],
  },
  {
    id: 'exam', order: '03', title: '真题工坊', category: 'Web 应用', type: 'Web & 移动端真题系统',
    ownership: '全权负责 · 端到端', closedSource: true, tags: ['React', 'TypeScript', 'FastAPI', 'KaTeX'],
    cardIntro: '答案未核验先隔离不进错题本，交卷前硬锁带荧光笔原页，6 条填空校验护住长卷刷题体验。',
    summary: '今晚扫完真题想先刷，标准答案明天才发——要是系统拿空值硬判，整张卷子都会弄脏错题本。我加了三道保护：没答案先进待核验区、交卷前锁死荧光笔原页、录标准答案拦住缺空跳号。',
    metrics: [['286 题', '长卷断点续做实测', '48 页卷面 50 题分组目录 + 未提交草稿恢复'], ['6 条校验规则', '填空参考答案写入守卫', '覆盖已核验保护/少空/空白/跳号/学生字段过滤'], ['7 步真机', 'Android + Playwright 验收', '单底栏、防剧透原页、取消修改不覆写']],
    arch: [
      ['01', '延后答案导入', '支持页码区间导入与跨页合题，允许先入题面后补答案，导航硬拆「卷面待处理」与「个人复习」。'], ['02', '待核验状态隔离', '答案未确认时进入「待核验」独立状态：保存作答、标明暂未判分、绝不入错题本，补答案后自动追认重判。'],
      ['03', '提交前防剧透闸门', '共享扫描件常带黄色荧光笔答案：交卷前「原页」只放行干净裁图或硬锁，交卷后才解锁带标记证据。'], ['04', '双源冲突两阶段提交', '原卷荧光笔（ABC）与独立求解（AB）打架时，桌面台仅高亮争议项 C 并要求待保存→确认保存两步落库。'],
    ],
    stories: [
      ['错题本绝对不能撒谎', '很多刷题工具默认「没配答案就当答错」，一次导入失误就能毁掉几周积累的错题本。我把「待核验」做成独立状态，学生交卷照样留痕、不阻塞下一题，等老师或自己补齐答案后一键回溯判分，从根上保住错题本可信度。'],
      ['被黄色荧光笔逼出来的防剧透设计', '刷高数卷时学生常怀疑 OCR 认错积分公式，忍不住点「原页」核对，偏偏学长传的扫描件满页都是荧光笔答案。于是按交卷状态把原图劈成两路：交卷前无干净图就直接硬锁，交卷后秒切带荧光笔的完整对照页。'],
      ['先做三套原型再上真机，砍掉双底栏', '移动端 390px 塞长公式和 286 题目录很容易翻车。我先搭出 A/B/C 三套交互原型对比合并成 A+C 混合版：KaTeX 公式横滑不撑破屏幕、50 题分组目录直达断点，进入做题页自动收起全局底栏，并在真机 Android 跑通 7 步流程和 3 条主导航回归。'],
    ],
    boundary: '本人独立负责端到端产品设计、状态机边界定义、三方案原型对照、独立开发落地与真机/Playwright 验收；6 条填空校验为函数级合成隔离用例，真实 PDF 导入与同步在隔离本地预览后端完成验收。',
    demo: '/projects/exam-demo/', alt: '提交结果显示作答已保存，参考答案待设置，暂未判分',
    gallery: [{ key: 'import', caption: '01　导入时允许暂不选答案，先做题后补传' }, { key: 'pending', caption: '02　作答已保存但暂未判分，严防误入错题本' }],
  },
  {
    id: 'timeline', order: '04', title: 'Pulse · 拾笺', category: '产品与前端', type: '团队开源协作 · 多身份语音空间',
    ownership: '团队协作 · PRD / Web 前端 / 文档', tags: ['PRD', 'React 18', 'TypeScript', 'Playwright'],
    cardIntro: '随身语音徽章的配套 Web 应用，按工作、家庭等身份整理语音笔记；我负责 PRD、仅 4 依赖前端与接口对齐。',
    summary: '随身语音徽章配套的记录应用，按工作、家庭等身份自动整理语音笔记。队友负责 ESP32 硬件和 Go 后端，我负责产品规划（PRD）、只留 4 个运行依赖的 Web 前端，以及前后端接口对齐和文档。',
    metrics: [['213 + 35', '单测 + 端到端全绿', '46 文件 Vitest/RTL + 9 组 Playwright E2E'], ['33 / 33', 'Docker 全栈联调通过', '7.6 秒跑完 + 后补 2 条自带 API Key 端到端测试'], ['仅 4 依赖', '克制零 UI/图表库前端', '10 路由懒加载 + 手写无障碍 SVG 图表']],
    arch: [
      ['01', 'PRD 与接口文档对齐', '拆三阶段里程碑；初版方案和后端改动对不上时，统一以真实接口为准更新文档，不让前后端各写各的。'], ['02', '并发 401 合并续期', '模块级 Promise 合并并发过期请求，只发 1 次刷新接口后原样重放，白名单加单次重试标记防死循环。'],
      ['03', '防呆硬件密钥交接', '服务端只存哈希、64 位设备令牌仅明文返一次：前端 4 位分组、剪贴板降级复制加离开前拦截防关页丢钥。'], ['04', 'AI 兜底与数据导出注销', '低置信度显式落「未识别」灰标、切筛选自动回第 1 页；支持自带 API Key（BYOK）脱敏配置与一键导出注销。'],
    ],
    stories: [
      ['懂硬件和安全约束，绑定页才不坑人', '团队把设备鉴权从绑定码升级为「只返回一次的 64 位明文 token、手抄进 ESP32 的 TF 卡 config.json」后，我没把一长串字符直接糊屏幕上，而是做了 4 位视觉分组、剪贴板降级复制和未确认离开前的 beforeunload 拦截，防手滑关页把令牌丢了。'],
      ['不堆组件库，怎么写稳生产级前端？', '界面本身克制，不想为了两张图和基础表单背重型组件库包袱，于是前端只留 React、Router、Axios 四个运行依赖：10 个路由套上 React.lazy 和路由级错误边界防白屏，用纯 SVG 写了带无障碍标签的趋势柱状图和环形占比图；针对 Node 22 全局 localStorage 残缺还手写了内存存储测试垫片，CI 里直接跑真 Nginx 容器验证 SPA 回退与 /api 延迟解析。'],
      ['为 AI 的不完美设计界面，而不是只画理想态', '真实语音管线必然有转写中、失败和低置信度。我给时间线做了多维筛选自动回第 1 页（防停在空页码），低置信度绝不强行误归类而是显式标灰，还补齐了自带 API Key（BYOK）脱敏回显与显式清空交互。'],
    ],
    boundary: '职责严格透明：本人负责 PRD、Web 前端（frontend/）、跨端文档与 README/CI 交付；ESP32-S3 嵌入式固件与 Go/Gin + MySQL + ASR/AI 后端归属团队队友。全栈联调报告亦如实记录 1 项非阻断 favicon 403 待改进项。',
    demo: '/projects/timeline-demo/', repo: 'https://github.com/chaojixinren/pulse', alt: '按工作身份筛选两条时间线记录',
  },
] as const;
export const PROJECT_CATEGORIES = ['全部', 'AI 应用', '开发工具', 'Web 应用', '产品与前端'] as const;