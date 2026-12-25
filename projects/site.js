'use strict';

(function () {
  const by = (id) => document.getElementById(id);

  function add(parent, kind, text, link, style) {
    const el = document.createElement(kind);
    if (text != null) el.textContent = text;
    if (link) el.href = link;
    if (style) el.className = style;
    parent.append(el);
    return el;
  }

  // 顶部资料链接（GitHub / 简历 / 联系），沿用 projects.js 中的 profile 数据
  for (const [label, url] of [
    ['GitHub', profile.github],
    ['简历', profile.resume],
    ['联系', profile.email && 'mailto:' + profile.email]
  ]) {
    if (url) add(by('links'), 'a', label, url);
  }

  let filter = '全部';
  const intro = {
    review: '结合模型判断和本地裁框检查，找出漏掉的选项和混入的邻题。',
    guard: '记录用户改过的要求，恢复任务时保留有效约束，交付前提醒漏验项。',
    exam: '参考答案还没核验时，先保存作答，避免把未判分的题目算进错题。',
    timeline: '我负责 PRD、前端和文档，让用户切换身份后能找到对应的录音。'
  };

  const HASH_RE = /^#[A-Za-z0-9-]+$/;
  let view = 'home';

  function externalize(anchor) {
    const href = anchor.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href)) {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
  }

  function link(parent, text, href, style) {
    const a = add(parent, 'a', text, href, style);
    externalize(a);
    return a;
  }

  function coverImage(container, src, alt) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = alt || '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.addEventListener('error', () => {
      const placeholder = document.createElement('span');
      placeholder.className = 'cover-placeholder';
      placeholder.textContent = alt || '';
      img.replaceWith(placeholder);
    });
    container.append(img);
    return img;
  }

  function currentProject() {
    const hash = location.hash;
    if (!HASH_RE.test(hash)) return null;
    return projects.find((p) => '#' + p.id === hash) || null;
  }

  function renderDetail(item) {
    const box = by('detail');
    box.replaceChildren();
    by('home').hidden = true;
    box.hidden = false;
    document.title = item.title + ' · 作品集';

    link(box, '← 返回作品列表', '#');
    add(box, 'small', item.type);
    const h1 = add(box, 'h1', item.title);
    h1.tabIndex = -1;
    add(box, 'p', item.summary);

    if (item.demo) link(box, '打开交互演示　↗', item.demo, 'cta');
    if (item.repo) link(box, '查看源码 ↗', item.repo);

    for (const [title, key] of [['问题', 'problem'], ['我的分工', 'role'], ['设计决策', 'approach'], ['验证结果', 'evidence']]) {
      if (item[key]) {
        const row = add(box, 'div', '', null, 'row');
        add(row, 'h2', title);
        add(row, 'p', item[key]);
      }
    }

    if (item.images) {
      const gallery = add(box, 'div', '', null, 'gallery');
      for (const [src, caption] of item.images) {
        const figure = add(gallery, 'figure', '');
        coverImage(figure, src, caption);
        add(figure, 'figcaption', caption);
      }
    }

    const next = projects[(projects.indexOf(item) + 1) % projects.length];
    link(box, '下一个项目　' + next.title + ' →', '#' + next.id);

    window.scrollTo(0, 0);
    h1.focus({ preventScroll: true });
    view = 'detail';
  }

  function renderHome() {
    const returning = view === 'detail';
    const filters = by('filters');
    const cards = by('cards');
    filters.replaceChildren();
    cards.replaceChildren();
    by('detail').hidden = true;
    by('home').hidden = false;
    document.title = '开发作品集';

    const labels = ['全部', ...new Set(projects.map((p) => p.category))];
    for (const label of labels) {
      const b = add(filters, 'button', label);
      b.type = 'button';
      b.dataset.filter = label;
      b.setAttribute('aria-pressed', String(label === filter));
      b.addEventListener('click', () => {
        filter = label;
        draw();
        const pressed = filters.querySelector('[data-filter="' + CSS.escape(label) + '"]');
        if (pressed) pressed.focus({ preventScroll: true });
      });
    }

    const visible = projects.filter((p) => filter === '全部' || filter === p.category);

    if (!visible.length) {
      add(cards, 'p', '当前分类下暂无项目。', null, 'empty');
    } else {
      visible.forEach((p) => {
        const i = projects.indexOf(p);
        const card = add(cards, 'article', '');
        card.dataset.id = p.id;
        if (p.cover) {
          const wrap = link(card, '', '#' + p.id, 'art');
          wrap.setAttribute('aria-label', p.title);
          coverImage(wrap, p.cover, p.alt);
        }
        add(card, 'small', String(i + 1).padStart(2, '0') + '　/　' + p.type);
        add(card, 'h2', p.title);
        add(card, 'p', intro[p.id] || p.summary);
        const tags = add(card, 'div', '', null, 'tags');
        (p.tags || []).forEach((t) => add(tags, 'span', t));
        link(card, '查看案例 →', '#' + p.id);
        if (p.demo) link(card, '离线体验 ↗', p.demo);
      });
    }

    if (returning) {
      const pressed = filters.querySelector('[aria-pressed="true"]');
      if (pressed) pressed.focus({ preventScroll: true });
    }
    view = 'home';
  }

  function draw() {
    const item = currentProject();
    if (item) renderDetail(item);
    else renderHome();
  }

  window.addEventListener('hashchange', draw);
  draw();
})();
