/* ==========================================================================
   Transify — UI Utilities: 3-Way Theme Manager, Hash Router, Toasts, SR Live
   ========================================================================== */

window.TransifyUI = {
  THEME_KEY: 'transify_studio_theme',

  initTheme() {
    let saved = 'light';
    try {
      const stored = localStorage.getItem(this.THEME_KEY);
      if (stored === 'light' || stored === 'dark' || stored === 'hc') saved = stored;
    } catch (_) {}
    this.setTheme(saved, false);

    document.querySelectorAll('[data-theme-set]').forEach(btn => {
      btn.addEventListener('click', () => {
        const next = btn.getAttribute('data-theme-set');
        this.setTheme(next, true);
      });
    });
  },

  setTheme(mode, announce = false) {
    const valid = ['light', 'dark', 'hc'].includes(mode) ? mode : 'light';
    document.documentElement.setAttribute('data-theme', valid);
    try { localStorage.setItem(this.THEME_KEY, valid); } catch (_) {}

    document.querySelectorAll('[data-theme-set]').forEach(btn => {
      const isCurrent = btn.getAttribute('data-theme-set') === valid;
      btn.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
    });

    if (announce) {
      const labels = { light: 'Light theme', dark: 'Dark theme', hc: 'High-Contrast WCAG AAA theme' };
      this.announce(`Switched to ${labels[valid]}`);
      this.toast(`Theme: ${labels[valid]}`, 'info');
    }
  },

  positionPillSlider(activeEl, sliderEl) {
    if (!activeEl || !sliderEl) return;
    const width = activeEl.offsetWidth;
    if (width <= 0) return;
    sliderEl.style.width = `${width}px`;
    sliderEl.style.transform = `translateX(${activeEl.offsetLeft}px)`;
    sliderEl.style.opacity = '1';
  },

  syncNavSlider() {
    const activeLink = document.querySelector('#nav-primary .nav-link.active');
    const slider = document.getElementById('nav-pill-slider');
    this.positionPillSlider(activeLink, slider);
  },

  initRouter(onRoute) {
    const resolveRoute = () => {
      const hash = (window.location.hash || '').replace('#', '').toLowerCase();
      if (hash === 'sign' || hash === 'braille' || hash === 'home') return hash;
      const path = (window.location.pathname || '/').replace(/\/+$/, '').toLowerCase();
      if (path === '/sign') return 'sign';
      if (path === '/braille') return 'braille';
      return 'home';
    };

    const navigate = () => {
      const route = resolveRoute();

      ['home', 'sign', 'braille'].forEach(r => {
        const view = document.getElementById(`view-${r}`);
        if (view) view.classList.toggle('active', r === route);
      });

      document.querySelectorAll('.nav-link').forEach(link => {
        const isCurrent = link.getAttribute('data-route') === route;
        link.classList.toggle('active', isCurrent);
        if (isCurrent) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      });

      requestAnimationFrame(() => this.syncNavSlider());

      if (typeof onRoute === 'function') onRoute(route);
      window.scrollTo({ top: 0, behavior: 'auto' });
    };

    window.addEventListener('hashchange', navigate);
    window.addEventListener('popstate', navigate);
    window.addEventListener('resize', () => this.syncNavSlider());
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => this.syncNavSlider());
    }
    navigate();
  },

  toast(message, variant = 'info', durationMs = 2600) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;

    const el = document.createElement('div');
    el.className = `toast toast-${variant}`;
    el.setAttribute('role', 'status');

    const text = document.createElement('span');
    text.textContent = message;

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'toast-close';
    closeBtn.setAttribute('aria-label', 'Dismiss notification');
    closeBtn.textContent = '×';

    const remove = () => {
      el.classList.add('is-leaving');
      setTimeout(() => el.remove(), 180);
    };

    closeBtn.addEventListener('click', remove);
    el.appendChild(text);
    el.appendChild(closeBtn);
    stack.appendChild(el);

    // Cap visible toasts to 2 for editorial cleanliness and zero UI obstruction
    while (stack.children.length > 2) {
      stack.firstElementChild.remove();
    }

    setTimeout(remove, durationMs);
  },

  announce(message) {
    const region = document.getElementById('sr-announcer');
    if (!region) return;
    region.textContent = '';
    setTimeout(() => { region.textContent = message; }, 20);
  },

  async copyText(text, successMsg = 'Copied to clipboard.') {
    const val = String(text || '').trim();
    if (!val) {
      this.toast('Nothing to copy yet.', 'warning');
      return false;
    }
    try {
      await navigator.clipboard.writeText(val);
      this.toast(successMsg, 'success');
      this.announce(successMsg);
      return true;
    } catch (_) {
      // Fallback for non-secure preview contexts
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        this.toast(successMsg, 'success');
        this.announce(successMsg);
        return true;
      } catch (err) {
        this.toast('Copy failed — please select text manually.', 'danger');
        return false;
      } finally {
        ta.remove();
      }
    }
  }
};
