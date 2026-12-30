/* ==========================================================================
   View 0: Home / Landing — Interactive Mini 6-Dot Braille Cell Controller
   ========================================================================== */

window.TransifyHome = {
  activeDots: [1],
  dotsToChar: {},

  init() {
    this.dotsToChar = window.TransifyData.buildDotsLookup();
    const buttons = document.querySelectorAll('[data-mini-dot]');
    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        const dot = parseInt(btn.getAttribute('data-mini-dot'), 10);
        const idx = this.activeDots.indexOf(dot);
        if (idx >= 0) this.activeDots.splice(idx, 1);
        else this.activeDots.push(dot);
        this.activeDots.sort((a, b) => a - b);
        this.render();
      });
    });
    this.render();
  },

  render() {
    document.querySelectorAll('[data-mini-dot]').forEach(btn => {
      const dot = parseInt(btn.getAttribute('data-mini-dot'), 10);
      const on = this.activeDots.includes(dot);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    const key = this.activeDots.join('');
    const unicode = window.TransifyData.dotsToUnicode(this.activeDots);
    const cp = unicode.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');
    const match = this.dotsToChar[key];

    const letterEl = document.getElementById('home-mini-letter');
    const dotsEl = document.getElementById('home-mini-dots');
    const uniEl = document.getElementById('home-mini-unicode');

    if (letterEl) {
      letterEl.textContent = this.activeDots.length === 0 ? '—' : (match ? match.char.toUpperCase() : '?');
    }
    if (dotsEl) {
      dotsEl.textContent = this.activeDots.length ? `Dots ${this.activeDots.join(', ')}` : 'No dots active';
    }
    if (uniEl) {
      uniEl.innerHTML = `<span class="mini-braille-glyph" aria-hidden="true">${unicode}</span> · U+${cp}`;
    }
  }
};
