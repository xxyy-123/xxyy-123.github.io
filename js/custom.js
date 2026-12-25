(function () {
  'use strict';

  function onReady(callback) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', callback, { once: true });
    } else {
      callback();
    }
  }

  function setupProgress() {
    if (!document.getElementById('post')) return;

    var bar = document.createElement('div');
    var fill = document.createElement('span');
    var frame = 0;

    bar.id = 'xx-progress';
    bar.setAttribute('aria-hidden', 'true');
    bar.appendChild(fill);
    document.body.appendChild(bar);

    function paint() {
      var root = document.documentElement;
      var available = root.scrollHeight - root.clientHeight;
      var progress = available > 0 ? Math.min(1, Math.max(0, root.scrollTop / available)) : 0;
      fill.style.transform = 'scaleX(' + progress + ')';
      frame = 0;
    }

    function requestPaint() {
      if (!frame) frame = window.requestAnimationFrame(paint);
    }

    window.addEventListener('scroll', requestPaint, { passive: true });
    window.addEventListener('resize', requestPaint, { passive: true });
    paint();
  }

  function setupKeyboardControls() {
    var controls = [
      {
        element: document.querySelector('#search-button .search'),
        label: '搜索文章',
        shortcuts: 'Control+K Meta+K'
      },
      {
        element: document.querySelector('#toggle-menu .site-page'),
        label: '打开导航菜单'
      }
    ];

    controls.forEach(function (control) {
      var element = control.element;
      if (!element) return;
      element.setAttribute('role', 'button');
      element.setAttribute('tabindex', '0');
      element.setAttribute('aria-label', control.label);
      if (control.shortcuts) element.setAttribute('aria-keyshortcuts', control.shortcuts);
    });

    document.addEventListener('keydown', function (event) {
      var target = event.target;
      var isTyping = target && (target.matches('input, textarea, select') || target.isContentEditable);
      var key = event.key.toLowerCase();

      if (event.key === 'Escape') {
        var searchDialog = document.querySelector('#local-search .search-dialog');
        if (searchDialog && window.getComputedStyle(searchDialog).display !== 'none') {
          window.setTimeout(function () {
            var searchButton = document.querySelector('#search-button .search');
            if (searchButton) searchButton.focus({ preventScroll: true });
          }, 520);
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && key === 'k' && !event.altKey) {
        var search = document.querySelector('#search-button .search');
        if (search) {
          event.preventDefault();
          search.click();
        }
        return;
      }

      if (isTyping || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;

      var control = target.closest && target.closest('#search-button .search, #toggle-menu .site-page');
      if (!control) return;
      event.preventDefault();
      control.click();
    });
  }

  function setupActiveNavigation() {
    var current = window.location.pathname.replace(/\/index\.html$/, '/');
    var links = document.querySelectorAll('#menus .menus_items a.site-page');

    links.forEach(function (link) {
      var linkPath = new URL(link.href, window.location.origin).pathname.replace(/\/index\.html$/, '/');
      var isCurrent = linkPath === '/' ? current === '/' : current.indexOf(linkPath) === 0;
      if (isCurrent) link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  }

  function setupHeaderState() {
    var header = document.getElementById('page-header');
    if (!header) return;
    var frame = 0;

    function paint() {
      header.classList.toggle('xx-is-scrolled', window.scrollY > 16);
      frame = 0;
    }

    window.addEventListener('scroll', function () {
      if (!frame) frame = window.requestAnimationFrame(paint);
    }, { passive: true });
    paint();
  }

  function setupReveal() {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
        !('IntersectionObserver' in window) ||
        !('animate' in Element.prototype)) return;

    var elements = document.querySelectorAll('.project-card, .post-row, .recent-post-item, #aside-content .card-widget');
    if (!elements.length) return;

    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.animate([
          { opacity: 0, transform: 'translateY(18px)' },
          { opacity: 1, transform: 'translateY(0)' }
        ], {
          duration: 520,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'none'
        });
        observer.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -5% 0px', threshold: 0.06 });

    elements.forEach(function (element) { observer.observe(element); });
  }

  function setupExternalLinkSafety() {
    document.querySelectorAll('a[target="_blank"]').forEach(function (link) {
      var rel = new Set((link.getAttribute('rel') || '').split(/\s+/).filter(Boolean));
      rel.add('noopener');
      rel.add('noreferrer');
      link.setAttribute('rel', Array.from(rel).join(' '));
    });
  }

  onReady(function () {
    setupProgress();
    setupKeyboardControls();
    setupActiveNavigation();
    setupHeaderState();
    setupReveal();
    setupExternalLinkSafety();
  });
}());
