/* ==========================================================================
   View 1: Hand Gesture / Sign Language Translator Controller
   Handles webcam lifecycle, 21-point hand skeleton canvas, ROI toggle,
   fullscreen HUD, 3-segment debounce, confidence ring, one-shot lock,
   ASL/BdSL lexicon, A–Z fingerspelling, and persistent sentence dock.
   ========================================================================== */

window.TransifySign = {
  isStreaming: false,
  isHolding: false,
  isProcessing: false,
  isFullscreen: false,
  roiMode: 'center', // 'center' | 'full'
  lexicon: 'asl',    // 'asl' | 'bdsl'
  stream: null,
  captureTimer: null,
  renderTimer: null,
  smoothTimer: null,
  offscreenCanvas: null,
  offscreenCtx: null,
  videoEl: null,
  canvasEl: null,
  ctx: null,

  lastLandmarks: null,
  lastFingerStates: null,
  lastHands: [],
  lastFrameDims: null,
  lastStatus: 'IDLE',
  lastConfirmedWord: '',
  lastConfirmedConf: 0,
  activeGestureLabel: '',
  wordAnimTimer: null,
  spelledWord: '',
  sentenceTokens: [],
  smoothedSentence: '',
  sessionId: 'default',
  signCatalog: [],
  catalogLoaded: false,
  catalogFilter: 'all',

  RING_CIRC: 238.76,

  init() {
    this.sessionId = 's_' + Math.random().toString(36).slice(2, 10) + '_' + Date.now().toString(36);
    this.videoEl = document.getElementById('sign-video');
    this.canvasEl = document.getElementById('sign-canvas');
    if (this.canvasEl) this.ctx = this.canvasEl.getContext('2d');

    try {
      const savedLang = localStorage.getItem('transify_sign_lexicon');
      if (savedLang === 'asl' || savedLang === 'bdsl') this.lexicon = savedLang;
    } catch (_) {}

    this.buildAlphabetGrid();
    this.bindEvents();
    this.applyLexiconUI();
    this.renderSentence();
    requestAnimationFrame(() => this.syncTabSlider());
    window.addEventListener('resize', () => this.syncTabSlider());
  },

  syncTabSlider() {
    const active = document.querySelector('.sign-mode-tab.active');
    const slider = document.getElementById('sign-tab-slider');
    window.TransifyUI?.positionPillSlider?.(active, slider);
  },

  buildAlphabetGrid() {
    const grid = document.getElementById('alphabet-grid');
    if (!grid) return;
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    grid.innerHTML = letters.map(l => `
      <button type="button" class="letter-btn" data-letter="${l}" aria-label="Letter ${l}">${l}</button>
    `).join('');

    grid.querySelectorAll('.letter-btn').forEach(btn => {
      btn.addEventListener('click', () => this.onLetterClick(btn.getAttribute('data-letter')));
    });
  },

  bindEvents() {
    // Camera start/stop
    document.getElementById('start-camera-btn')?.addEventListener('click', () => this.startCamera());
    document.getElementById('stop-camera-btn')?.addEventListener('click', () => this.stopCamera());
    document.getElementById('btn-next-move')?.addEventListener('click', () => this.resumeNextMove());

    // Lexicon toggle
    document.getElementById('lang-asl-btn')?.addEventListener('click', () => this.setLexicon('asl'));
    document.getElementById('lang-bdsl-btn')?.addEventListener('click', () => this.setLexicon('bdsl'));

    // ROI toggle
    document.getElementById('roi-toggle-btn')?.addEventListener('click', () => this.toggleRoi());

    // Fullscreen toggle
    document.getElementById('fullscreen-btn')?.addEventListener('click', () => this.toggleFullscreen());
    document.addEventListener('fullscreenchange', () => this.syncFullscreenState());
    document.addEventListener('webkitfullscreenchange', () => this.syncFullscreenState());

    // Mode tabs (Sign | Letters | Signs 62)
    document.getElementById('tab-sign-words')?.addEventListener('click', () => this.switchTab('words'));
    document.getElementById('tab-sign-letters')?.addEventListener('click', () => this.switchTab('letters'));
    document.getElementById('tab-sign-catalog')?.addEventListener('click', () => this.switchTab('catalog'));

    // Signs catalog filter buttons
    document.querySelectorAll('.catalog-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        this.catalogFilter = btn.getAttribute('data-catalog-filter') || 'all';
        document.querySelectorAll('.catalog-filter-btn').forEach(b => {
          const active = b === btn;
          b.classList.toggle('active', active);
          b.setAttribute('aria-pressed', String(active));
        });
        this.renderSignCatalog();
      });
    });

    // Word actions
    document.getElementById('speak-word-btn')?.addEventListener('click', (e) => {
      if (this.lastConfirmedWord) {
        window.TransifyTTS.speak(this.lastConfirmedWord, e.currentTarget);
      }
    });
    document.getElementById('add-to-sentence-btn')?.addEventListener('click', () => {
      if (this.lastConfirmedWord) {
        this.addToken(this.lastConfirmedWord);
        window.TransifyUI.toast(`Added "${this.lastConfirmedWord}" to sentence.`, 'success');
      }
    });

    // Letters (A–Z) controls
    document.getElementById('spell-space-btn')?.addEventListener('click', () => this.commitSpelledWord());
    document.getElementById('spell-add-word-btn')?.addEventListener('click', () => this.commitSpelledWord());
    document.getElementById('spell-back-btn')?.addEventListener('click', () => this.backspaceLetter());
    document.getElementById('spell-clear-btn')?.addEventListener('click', () => this.clearSpelledWord());

    // Sentence Dock actions
    document.getElementById('speak-sentence-btn')?.addEventListener('click', (e) => {
      const toSpeak = this.smoothedSentence || window.TransifyAPI.localSmoothSentence(this.sentenceTokens);
      if (toSpeak) {
        window.TransifyTTS.speak(toSpeak, e.currentTarget);
      } else {
        window.TransifyUI.toast('Build a sentence first to speak it aloud.', 'warning');
      }
    });
    document.getElementById('copy-sentence-btn')?.addEventListener('click', () => {
      const toCopy = this.smoothedSentence || window.TransifyAPI.localSmoothSentence(this.sentenceTokens);
      window.TransifyUI.copyText(toCopy, 'Sentence copied to clipboard.');
    });
    document.getElementById('clear-sentence-btn')?.addEventListener('click', () => this.clearSentence());

    // Escape exits CSS fullscreen fallback; Space/Enter resumes after one-shot confirmation
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.isFullscreen && !document.fullscreenElement) {
        this.setFullscreen(false);
        return;
      }
      if (this.isHolding && (e.code === 'Space' || e.key === 'Enter')) {
        const tag = (e.target && e.target.tagName) || '';
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
        e.preventDefault();
        this.resumeNextMove();
      }
    });
  },

  switchTab(tab) {
    const isWords = tab === 'words';
    const isLetters = tab === 'letters';
    const isCatalog = tab === 'catalog';

    const wTab = document.getElementById('tab-sign-words');
    const lTab = document.getElementById('tab-sign-letters');
    const cTab = document.getElementById('tab-sign-catalog');
    const wPane = document.getElementById('pane-sign-words');
    const lPane = document.getElementById('pane-sign-letters');
    const cPane = document.getElementById('pane-sign-catalog');

    wTab?.classList.toggle('active', isWords);
    wTab?.setAttribute('aria-selected', String(isWords));
    lTab?.classList.toggle('active', isLetters);
    lTab?.setAttribute('aria-selected', String(isLetters));
    cTab?.classList.toggle('active', isCatalog);
    cTab?.setAttribute('aria-selected', String(isCatalog));

    wPane?.classList.toggle('active', isWords);
    lPane?.classList.toggle('active', isLetters);
    cPane?.classList.toggle('active', isCatalog);
    requestAnimationFrame(() => this.syncTabSlider());

    if (isCatalog && !this.catalogLoaded) {
      this.loadSignCatalog();
    }

    // Reset per-session consensus votes so stale frames do not carry across modes
    if (this.isStreaming && !isCatalog) {
      window.TransifyAPI.resetSign(this.sessionId);
      this.setSegments(0, false);
      this.setRoiState('idle');
    }

    const labels = { words: 'Sign Recognition', letters: 'Fingerspelling A to Z', catalog: 'Signs 62 Catalog' };
    window.TransifyUI.announce(`Switched to ${labels[tab] || tab}`);
  },

  async loadSignCatalog() {
    const listEl = document.getElementById('sign-catalog-list');
    if (listEl) listEl.textContent = 'Loading 62 trained signs…';
    const [twoRes, oneRes] = await Promise.all([
      window.TransifyAPI.getTwoHandClasses(),
      window.TransifyAPI.getHagridClasses()
    ]);
    const twoItems = (twoRes && Array.isArray(twoRes.classes)) ? twoRes.classes : [];
    const oneItems = (oneRes && Array.isArray(oneRes.classes)) ? oneRes.classes : [];
    this.signCatalog = [...twoItems, ...oneItems];
    this.catalogLoaded = this.signCatalog.length > 0;
    const badge = document.getElementById('catalog-count-badge');
    if (badge) badge.textContent = `${this.signCatalog.length} signs`;
    this.renderSignCatalog();
  },

  renderSignCatalog() {
    const listEl = document.getElementById('sign-catalog-list');
    if (!listEl) return;
    listEl.textContent = '';

    const filtered = this.signCatalog.filter(item => {
      if (this.catalogFilter === 'two') return Boolean(item.two_handed);
      if (this.catalogFilter === 'one') return !item.two_handed;
      return true;
    });

    if (!filtered.length) {
      const empty = document.createElement('p');
      empty.className = 'sentence-empty';
      empty.textContent = 'No signs loaded yet. Ensure the server is awake and retry.';
      listEl.appendChild(empty);
      return;
    }

    filtered.forEach(item => {
      const card = document.createElement('div');
      card.className = 'catalog-card';
      card.setAttribute('role', 'listitem');

      const body = document.createElement('div');
      body.className = 'catalog-card-body';

      const top = document.createElement('div');
      top.className = 'catalog-card-top';

      const title = document.createElement('strong');
      title.className = 'catalog-card-title';
      title.textContent = item.display || item.label;

      const kind = document.createElement('span');
      kind.className = `badge mono ${item.two_handed ? 'badge-accent' : ''}`;
      kind.textContent = item.two_handed ? '2-HAND' : '1-HAND';

      top.append(title, kind);

      const desc = document.createElement('p');
      desc.className = 'catalog-card-desc';
      desc.textContent = item.description || item.meaning || '';

      body.append(top, desc);

      const speakBtn = document.createElement('button');
      speakBtn.type = 'button';
      speakBtn.className = 'catalog-speak-btn';
      speakBtn.setAttribute('aria-label', `Speak ${item.english || item.display || item.label}`);
      speakBtn.textContent = 'Speak';
      speakBtn.addEventListener('click', (e) => {
        window.TransifyTTS.speak(item.english || item.display || item.label, e.currentTarget);
      });

      card.append(body, speakBtn);
      listEl.appendChild(card);
    });
  },

  setLexicon(lang) {
    if (lang !== 'asl' && lang !== 'bdsl') return;
    this.lexicon = lang;
    try { localStorage.setItem('transify_sign_lexicon', lang); } catch (_) {}
    this.applyLexiconUI();
    window.TransifyAPI.resetSign(this.sessionId);
    window.TransifyUI.toast(`Sign lexicon set to ${lang.toUpperCase()}`, 'info');
  },

  applyLexiconUI() {
    const aslBtn = document.getElementById('lang-asl-btn');
    const bdslBtn = document.getElementById('lang-bdsl-btn');
    aslBtn?.classList.toggle('active', this.lexicon === 'asl');
    aslBtn?.setAttribute('aria-pressed', String(this.lexicon === 'asl'));
    bdslBtn?.classList.toggle('active', this.lexicon === 'bdsl');
    bdslBtn?.setAttribute('aria-pressed', String(this.lexicon === 'bdsl'));

    const badge = document.getElementById('spell-lang-badge');
    if (badge) badge.textContent = this.lexicon === 'bdsl' ? 'BdSL Alphabet' : 'ASL Alphabet';

    const meta = document.getElementById('pred-meta-line');
    if (meta && !this.lastConfirmedWord) {
      meta.textContent = this.lexicon.toUpperCase();
    }
  },

  toggleRoi() {
    this.roiMode = this.roiMode === 'center' ? 'full' : 'center';
    const box = document.getElementById('sign-roi-box');
    const btn = document.getElementById('roi-toggle-btn');
    const lbl = document.getElementById('roi-toggle-label');
    const isFull = this.roiMode === 'full';
    box?.classList.toggle('fullscreen-mode', isFull);
    btn?.classList.toggle('is-active', isFull);
    btn?.setAttribute('aria-pressed', String(isFull));
    if (lbl) lbl.textContent = isFull ? 'Full ROI' : 'Center ROI';
  },

  async toggleFullscreen() {
    const stage = document.getElementById('sign-stage');
    if (!stage) return;
    if (!this.isFullscreen) {
      this.setFullscreen(true);
      try {
        if (stage.requestFullscreen) await stage.requestFullscreen();
        else if (stage.webkitRequestFullscreen) stage.webkitRequestFullscreen();
      } catch (_) {
        // CSS fullscreen fallback remains active
      }
    } else {
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
        else if (document.webkitFullscreenElement) document.webkitExitFullscreen();
        else this.setFullscreen(false);
      } catch (_) {
        this.setFullscreen(false);
      }
    }
  },

  setFullscreen(on) {
    this.isFullscreen = on;
    document.getElementById('sign-stage')?.classList.toggle('stage-fullscreen', on);
    const btn = document.getElementById('fullscreen-btn');
    const lbl = document.getElementById('fullscreen-btn-label');
    btn?.setAttribute('aria-pressed', String(on));
    btn?.classList.toggle('is-active', on);
    if (lbl) lbl.textContent = on ? 'Exit Fullscreen' : 'Fullscreen';
  },

  syncFullscreenState() {
    const nativeFs = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    if (!nativeFs && this.isFullscreen) this.setFullscreen(false);
  },

  /* ---------- Camera Lifecycle ---------- */
  async startCamera() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
        audio: false
      });
      if (this.videoEl) {
        this.videoEl.srcObject = this.stream;
        await this.videoEl.play();
      }
      this.isStreaming = true;
      this.isHolding = false;

      document.getElementById('camera-overlay-icon')?.classList.remove('is-error');
      document.getElementById('camera-overlay').style.display = 'none';
      document.getElementById('stop-camera-btn').style.display = 'inline-flex';
      document.getElementById('sign-caret')?.classList.add('live');

      this.setStatus('ready', 'Show your hand in the box');
      this.setStatusLine('Camera active — hold hand steadily inside the guide box.');
      window.TransifyUI.toast(`Camera started (${this.lexicon.toUpperCase()} tracking).`, 'success');
      window.TransifyAPI.resetSign(this.sessionId);

      this.startLoops();
    } catch (_) {
      this.showCameraBlocked();
    }
  },

  showCameraBlocked() {
    const overlay = document.getElementById('camera-overlay');
    if (overlay) overlay.style.display = 'flex';
    document.getElementById('camera-overlay-icon')?.classList.add('is-error');
    document.getElementById('camera-overlay-title').textContent = 'Camera access is blocked';
    document.getElementById('camera-overlay-body').textContent = 'Allow camera permission in your browser site settings, then click Try again.';
    document.getElementById('start-camera-btn').textContent = 'Try again';
    this.setStatus('error', 'Camera blocked');
    this.setStatusLine('Camera permission denied — use the A–Z tab or allow camera access.');
    window.TransifyUI.toast('Camera access blocked or unavailable.', 'danger');
  },

  stopCamera() {
    if (this.stream) {
      this.stream.getTracks().forEach(t => t.stop());
      this.stream = null;
    }
    if (this.videoEl) this.videoEl.srcObject = null;
    this.isStreaming = false;
    this.isHolding = false;
    this.isProcessing = false;
    this.lastLandmarks = null;
    this.lastFingerStates = null;
    this.lastHands = [];

    if (this.captureTimer) clearInterval(this.captureTimer);
    if (this.renderTimer) clearInterval(this.renderTimer);
    this.captureTimer = null;
    this.renderTimer = null;

    if (this.ctx && this.canvasEl) {
      this.ctx.clearRect(0, 0, this.canvasEl.width, this.canvasEl.height);
    }

    document.getElementById('stop-camera-btn').style.display = 'none';
    document.getElementById('sign-next-move-overlay').style.display = 'none';
    document.getElementById('sign-caret')?.classList.remove('live');
    const overlay = document.getElementById('camera-overlay');
    if (overlay) overlay.style.display = 'flex';
    document.getElementById('camera-overlay-icon')?.classList.remove('is-error');
    document.getElementById('camera-overlay-title').textContent = 'Camera is off';
    document.getElementById('camera-overlay-body').textContent = 'Video frames are processed to detect signs and are never recorded or stored.';
    document.getElementById('start-camera-btn').textContent = 'Start Camera';

    this.setStatus('off', 'Camera off');
    this.setStatusLine('Start the camera to recognize signs.');
    this.setRoiState('idle');
    this.setSegments(0, false);
  },

  startLoops() {
    if (this.renderTimer) clearInterval(this.renderTimer);
    this.renderTimer = setInterval(() => {
      if (this.isStreaming) this.drawSkeleton();
    }, 40);

    if (this.captureTimer) clearInterval(this.captureTimer);
    this.captureTimer = setInterval(async () => {
      if (!this.isStreaming || this.isHolding || this.isProcessing) return;
      if (!this.videoEl || this.videoEl.readyState < 2 || !this.videoEl.videoWidth) return;

      this.isProcessing = true;
      try {
        const vw = this.videoEl.videoWidth || 640;
        const vh = this.videoEl.videoHeight || 480;
        const capW = Math.min(640, vw);
        const capH = Math.max(180, Math.round(capW * (vh / vw)));
        if (!this.offscreenCanvas) {
          this.offscreenCanvas = document.createElement('canvas');
          this.offscreenCtx = this.offscreenCanvas.getContext('2d');
        }
        if (this.offscreenCanvas.width !== capW || this.offscreenCanvas.height !== capH) {
          this.offscreenCanvas.width = capW;
          this.offscreenCanvas.height = capH;
        }
        this.offscreenCtx.drawImage(this.videoEl, 0, 0, capW, capH);
        const image_b64 = this.offscreenCanvas.toDataURL('image/jpeg', 0.72);
        const roi = this.roiMode === 'full' ? [0.0, 0.0, 1.0, 1.0] : [0.06, 0.04, 0.94, 0.96];

        const data = await window.TransifyAPI.processSignFrame({
          image_b64,
          mode: this.isLettersTab() ? 'fingerspell' : 'expressions',
          language_mode: this.lexicon,
          roi,
          session_id: this.sessionId
        });

        this.handleFrameResult(data);
      } finally {
        this.isProcessing = false;
      }
    }, 120);
  },

  isLettersTab() {
    return document.getElementById('tab-sign-letters')?.classList.contains('active');
  },

  handleFrameResult(data) {
    if (!data) return;
    if (data.rate_limited) {
      this.setStatus('analyzing', 'Pausing briefly…');
      this.setStatusLine('Rate limit reached — resuming shortly.');
      return;
    }
    if (data.waking_up) {
      this.lastStatus = 'IDLE';
      this.setStatus('analyzing', 'Waking up AI server…');
      this.setRoiState('idle');
      this.setSegments(0, false);
      this.setStatusLine(data.display_text || 'Waking up AI server (takes ~20–30s on first use)…');
      return;
    }
    if (!data.success) return;

    if (data.tracker_ready === false) {
      this.lastStatus = 'ERROR';
      this.setStatus('error', 'Tracker unavailable');
      this.setRoiState('idle');
      this.setSegments(0, false);
      this.setStatusLine('Hand tracking model is unavailable on the server. Use the A–Z tab.');
      return;
    }

    if (data.hand_detected && Array.isArray(data.hands) && data.hands.length) {
      this.lastHands = data.hands;
      this.lastLandmarks = data.hands[0].landmarks || null;
      this.lastFingerStates = data.hands[0].finger_states || null;
      this.lastFrameDims = Array.isArray(data.frame_dims) ? data.frame_dims : null;
    } else if (data.hand_detected && Array.isArray(data.landmarks)) {
      this.lastHands = [{ landmarks: data.landmarks, finger_states: Array.isArray(data.finger_states) ? data.finger_states : null }];
      this.lastLandmarks = data.landmarks;
      this.lastFingerStates = Array.isArray(data.finger_states) ? data.finger_states : null;
      this.lastFrameDims = Array.isArray(data.frame_dims) ? data.frame_dims : null;
    } else {
      this.lastHands = [];
      this.lastLandmarks = null;
      this.lastFingerStates = null;
    }

    const handCount = Number(data.hand_count || (this.lastHands ? this.lastHands.length : 0));

    if (data.status === 'CONFIRMED' && data.label && data.label !== 'IDLE' && data.label !== 'ANALYZING') {
      const display = (data.display_text || data.label).replace(/_/g, ' ');
      const conf = Number(data.confidence || 0.98);
      if (this.isLettersTab() || data.is_word === false) {
        const ch = String(data.letter || data.label).charAt(0).toUpperCase();
        this.applyConfirmedWord(display, conf, data.gloss || `Letter ${ch}`);
        this.holdResult(ch, true);
        if (ch && /^[A-Z]$/.test(ch)) {
          this.spelledWord += ch;
          this.renderSpelledWord();
        }
      } else {
        const glossPrefix = data.two_handed ? '2-Hand · ' : '';
        this.applyConfirmedWord(display, conf, glossPrefix + (data.gloss || data.label));
        this.holdResult(display, false);
        this.addToken(display);
      }
    } else if (data.status === 'ANALYZING' || data.status === 'DEBOUNCING') {
      let votes = Number(data.votes || 0);
      let reqVotes = Number(data.required_votes || 3);
      if (!votes && typeof data.consensus_progress === 'string' && data.consensus_progress.includes('/')) {
        const parts = data.consensus_progress.split('/');
        votes = parseInt(parts[0], 10) || 1;
        reqVotes = parseInt(parts[1], 10) || 3;
      }
      if (!votes) votes = 1;
      const cand = data.candidate_label ? String(data.candidate_label).replace(/_/g, ' ') : '';
      const pct = Math.min(99, Math.round((votes / reqVotes) * 100));
      const modeTag = data.two_handed ? '2-Hand ' : '';
      this.lastStatus = 'ANALYZING';
      this.setStatus('analyzing', cand ? `Analyzing ${modeTag}${cand}…` : 'Analyzing — hold steady');
      this.setRoiState('analyzing');
      this.setSegments(Math.min(2, votes), false);
      this.setStatusLine(cand ? `Analyzing ${modeTag}${cand} — hold steady (${votes} of ${reqVotes})` : `Matching frame ${votes} of ${reqVotes}`);

      // Animate partial ring & candidate readout during analysis
      const ring = document.getElementById('confidence-ring');
      const confPct = document.getElementById('pred-conf-pct');
      const rawConf = Number(data.confidence || 0);
      if (ring && rawConf > 0) {
        ring.style.strokeDashoffset = String(this.RING_CIRC * (1 - Math.min(1, rawConf * (votes / reqVotes))));
        ring.style.stroke = 'var(--accent)';
      }
      if (confPct && rawConf > 0) {
        confPct.textContent = `${Math.round(rawConf * 100)}%`;
      }
      const hudWord = document.getElementById('hud-word');
      const hudConf = document.getElementById('hud-conf');
      if (hudWord) hudWord.textContent = cand || 'Analyzing…';
      if (hudConf) hudConf.textContent = `${pct}%`;
    } else if (data.status === 'OUT_OF_ROI') {
      this.lastStatus = 'IDLE';
      this.setStatus('ready', 'Move hand inside guide');
      this.setRoiState('idle');
      this.setSegments(0, false);
      this.setStatusLine('Move your hand inside the guide box.');
    } else if (data.hand_detected) {
      this.lastStatus = 'READY';
      this.setStatus('ready', handCount === 2 ? '2 hands detected' : 'Hand detected');
      this.setRoiState('idle');
      this.setSegments(1, false);
      this.setStatusLine(handCount === 2 ? 'Both hands detected — hold a two-hand or single-hand sign.' : 'Hand detected — form a sign.');
    } else {
      this.lastStatus = 'IDLE';
      this.setStatus('ready', 'Show your hand');
      this.setRoiState('idle');
      this.setSegments(0, false);
      this.setStatusLine('Hold your hand inside the guide box.');
    }
  },

  applyConfirmedWord(word, conf, gloss = '') {
    this.lastConfirmedWord = word;
    this.lastConfirmedConf = conf;
    this.lastStatus = 'CONFIRMED';

    const pct = Math.round(conf * 100);
    const hasBn = /[\u0980-\u09FF]/.test(word);
    this.setStatus('confirmed', `Confirmed: ${word}`);
    this.setRoiState('confirmed');
    this.setSegments(3, true);
    this.setStatusLine(`Confirmed after 3 matching frames · ${this.lexicon.toUpperCase()}`);

    const displayEl = document.getElementById('pred-word-display');
    if (displayEl) {
      if (this.wordAnimTimer) clearTimeout(this.wordAnimTimer);
      displayEl.classList.remove('is-idle', 'word-pop');
      displayEl.classList.toggle('bn', hasBn);
      displayEl.textContent = word;
      void displayEl.offsetWidth;
      displayEl.classList.add('word-pop');

      let size = 72;
      const minSize = 34;
      displayEl.style.fontSize = `${size}px`;
      while (displayEl.scrollWidth > displayEl.clientWidth && size > minSize) {
        size -= 2;
        displayEl.style.fontSize = `${size}px`;
      }
    }

    const metaEl = document.getElementById('pred-meta-line');
    if (metaEl) metaEl.textContent = `Lexicon: ${this.lexicon.toUpperCase()}${gloss ? ' · ' + gloss : ''}`;

    // Confidence ring SVG update
    const ring = document.getElementById('confidence-ring');
    const confPct = document.getElementById('pred-conf-pct');
    if (ring) {
      ring.style.strokeDashoffset = String(this.RING_CIRC * (1 - Math.min(1, Math.max(0, conf))));
      ring.style.stroke = '#10B981';
    }
    if (confPct) confPct.textContent = `${pct}%`;

    // Fullscreen HUD update
    const hudWord = document.getElementById('hud-word');
    const hudConf = document.getElementById('hud-conf');
    if (hudWord) hudWord.textContent = word;
    if (hudConf) hudConf.textContent = `${pct}% CONF`;

    // Enable Speak & Add actions
    const speakBtn = document.getElementById('speak-word-btn');
    const speakLbl = document.getElementById('speak-word-label');
    const addBtn = document.getElementById('add-to-sentence-btn');
    if (speakBtn) speakBtn.disabled = false;
    if (speakLbl) speakLbl.textContent = `Speak ${word}`;
    if (addBtn) addBtn.disabled = false;

    window.TransifyUI.announce(`Recognized sign: ${word}, ${pct} percent sure.`);
  },

  holdResult(label, isLetter = false) {
    this.isHolding = true;
    if (this.videoEl && !this.videoEl.paused) {
      try { this.videoEl.pause(); } catch (_) {}
    }
    const overlay = document.getElementById('sign-next-move-overlay');
    const lbl = document.getElementById('sign-next-move-label');
    const btn = document.getElementById('btn-next-move');
    if (lbl) lbl.textContent = isLetter ? `✓ Letter: ${label}` : `✓ Sign: ${label}`;
    if (btn) btn.textContent = 'Next sign (Space)';
    if (overlay) overlay.style.display = 'flex';
  },

  async resumeNextMove() {
    this.isHolding = false;
    document.getElementById('sign-next-move-overlay').style.display = 'none';
    if (this.videoEl && this.isStreaming && this.videoEl.paused) {
      try { await this.videoEl.play(); } catch (_) {}
    }
    await window.TransifyAPI.resetSign(this.sessionId);
    this.setRoiState('idle');
    this.setSegments(0, false);
    this.setStatus('ready', 'Show your hand in the box');
  },

  /* ---------- Dual-Hand 42-Point Skeleton Canvas Renderer ---------- */
  drawSkeleton() {
    if (!this.ctx || !this.canvasEl || !this.videoEl) return;
    const rect = this.canvasEl.getBoundingClientRect();
    const w = Math.round(rect.width) || 640;
    const h = Math.round(rect.height) || 480;
    if (this.canvasEl.width !== w || this.canvasEl.height !== h) {
      this.canvasEl.width = w;
      this.canvasEl.height = h;
    }
    const ctx = this.ctx;
    ctx.clearRect(0, 0, w, h);

    const handsToDraw = (Array.isArray(this.lastHands) && this.lastHands.length)
      ? this.lastHands
      : (this.lastLandmarks && this.lastLandmarks.length >= 21
          ? [{ landmarks: this.lastLandmarks, finger_states: this.lastFingerStates }]
          : []);
    if (!handsToDraw.length) return;

    const confirmed = this.lastStatus === 'CONFIRMED';
    const vw = this.videoEl.videoWidth || (this.lastFrameDims ? this.lastFrameDims[0] : 640);
    const vh = this.videoEl.videoHeight || (this.lastFrameDims ? this.lastFrameDims[1] : 480);
    const scale = Math.max(w / vw, h / vh);
    const drawW = vw * scale;
    const drawH = vh * scale;
    const offX = (w - drawW) / 2;
    const offY = (h - drawH) / 2;

    const chains = [
      [[1, 2], [2, 3], [3, 4]],
      [[5, 6], [6, 7], [7, 8]],
      [[9, 10], [10, 11], [11, 12]],
      [[13, 14], [14, 15], [15, 16]],
      [[17, 18], [18, 19], [19, 20]]
    ];

    handsToDraw.forEach((handObj, hIdx) => {
      const lms = handObj && handObj.landmarks;
      if (!Array.isArray(lms) || lms.length < 21) return;

      // Mirror X to match mirrored preview video
      const pts = lms.map(p => [offX + (1 - p[0]) * drawW, offY + p[1] * drawH]);
      const states = Array.isArray(handObj.finger_states) && handObj.finger_states.length === 5
        ? handObj.finger_states
        : [true, true, true, true, true];

      // Hand 1: primary accent blue; Hand 2: distinct teal; both turn emerald on confirm
      const activeColor = confirmed ? '#10B981' : (hIdx === 0 ? '#3B82F6' : '#06B6D4');
      const foldedColor = 'rgba(148, 163, 184, 0.50)';
      const palmColor = confirmed
        ? 'rgba(16, 185, 129, 0.90)'
        : (hIdx === 0 ? 'rgba(59, 130, 246, 0.88)' : 'rgba(6, 182, 212, 0.88)');
      const palmFill = confirmed
        ? 'rgba(16, 185, 129, 0.14)'
        : (hIdx === 0 ? 'rgba(59, 130, 246, 0.14)' : 'rgba(6, 182, 212, 0.14)');

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.fillStyle = palmFill;
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      ctx.lineTo(pts[5][0], pts[5][1]);
      ctx.lineTo(pts[17][0], pts[17][1]);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = palmColor;
      ctx.lineWidth = 3.5;
      [[0, 1], [0, 5], [0, 9], [0, 13], [0, 17], [5, 9], [9, 13], [13, 17]].forEach(([a, b]) => {
        ctx.beginPath();
        ctx.moveTo(pts[a][0], pts[a][1]);
        ctx.lineTo(pts[b][0], pts[b][1]);
        ctx.stroke();
      });

      ctx.lineWidth = 4;
      chains.forEach((chain, idx) => {
        ctx.strokeStyle = states[idx] ? activeColor : foldedColor;
        chain.forEach(([a, b]) => {
          ctx.beginPath();
          ctx.moveTo(pts[a][0], pts[a][1]);
          ctx.lineTo(pts[b][0], pts[b][1]);
          ctx.stroke();
        });
      });

      for (let i = 0; i < 21; i++) {
        const [x, y] = pts[i];
        ctx.beginPath();
        ctx.arc(x, y, i === 0 ? 5.5 : 4.2, 0, Math.PI * 2);
        ctx.fillStyle = activeColor;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#0E0C17';
        ctx.stroke();
      }
      ctx.restore();
    });
  },

  /* ---------- Status / Indicator Helpers ---------- */
  setStatus(state, text) {
    const dot = document.getElementById('sign-status-dot');
    const txt = document.getElementById('sign-status-text');
    if (dot) {
      dot.className = 'status-dot';
      if (state === 'ready') dot.classList.add('state-ready');
      else if (state === 'analyzing') dot.classList.add('state-analyzing');
      else if (state === 'confirmed') dot.classList.add('state-confirmed');
      else if (state === 'error') dot.classList.add('state-error');
    }
    if (txt) txt.textContent = text;
  },

  setStatusLine(text) {
    const el = document.getElementById('pred-status-line');
    if (el) el.textContent = text;
  },

  setRoiState(state) {
    const box = document.getElementById('sign-roi-box');
    if (!box) return;
    box.classList.toggle('analyzing', state === 'analyzing');
    box.classList.toggle('confirmed', state === 'confirmed');
  },

  setSegments(count, confirmed = false) {
    const clamped = Math.max(0, Math.min(3, count));
    const bar = document.getElementById('sign-segments-bar');
    if (bar) bar.setAttribute('aria-valuenow', String(clamped));
    const badge = document.getElementById('consensus-badge');
    if (badge) badge.textContent = `${clamped} of 3`;
    [1, 2, 3].forEach(i => {
      const seg = document.getElementById(`seg-${i}`);
      if (!seg) return;
      seg.classList.toggle('on', !confirmed && i <= clamped);
      seg.classList.toggle('confirmed', confirmed && i <= clamped);
    });
  },

  /* ---------- Fingerspelling (Letters A–Z) ---------- */
  onLetterClick(letter) {
    if (!letter || letter.length !== 1) return;
    this.spelledWord += letter.toUpperCase();
    this.renderSpelledWord();
    window.TransifyAPI.fingerspell({ direct_letter: letter.toUpperCase(), session_id: this.sessionId });
  },

  backspaceLetter() {
    this.spelledWord = this.spelledWord.slice(0, -1);
    this.renderSpelledWord();
    window.TransifyAPI.fingerspell({ direct_letter: 'DELETE', session_id: this.sessionId });
  },

  commitSpelledWord() {
    const word = this.spelledWord.trim();
    if (!word) {
      window.TransifyUI.toast('Tap letters A–Z to spell a word first.', 'warning');
      return;
    }
    const formatted = word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    this.addToken(formatted);
    this.spelledWord = '';
    this.renderSpelledWord();
    window.TransifyAPI.fingerspell({ direct_letter: 'SPACE', session_id: this.sessionId });
    window.TransifyUI.toast(`Added "${formatted}" to sentence.`, 'success');
  },

  clearSpelledWord() {
    this.spelledWord = '';
    this.renderSpelledWord();
    window.TransifyAPI.resetFingerspell(this.sessionId);
    window.TransifyUI.toast('Spelling buffer cleared.', 'info');
  },

  renderSpelledWord() {
    const el = document.getElementById('spelled-word-display');
    if (el) el.textContent = this.spelledWord || '—';
  },

  /* ---------- Persistent Sentence Builder (280ms Auto-Smooth) ---------- */
  addToken(token) {
    const clean = String(token || '').trim();
    if (!clean) return;
    this.sentenceTokens.push(clean);
    this.renderSentence();
    this.scheduleSmooth();
  },

  removeToken(index) {
    this.sentenceTokens.splice(index, 1);
    this.renderSentence();
    this.scheduleSmooth();
  },

  clearSentence() {
    this.sentenceTokens = [];
    this.smoothedSentence = '';
    this.renderSentence();
    window.TransifyAPI.resetSentence(this.sessionId);
    window.TransifyUI.toast('Sentence cleared.', 'info');
  },

  scheduleSmooth() {
    if (this.smoothTimer) clearTimeout(this.smoothTimer);
    if (!this.sentenceTokens.length) {
      this.smoothedSentence = '';
      this.renderSentenceText();
      return;
    }
    this.smoothTimer = setTimeout(async () => {
      const res = await window.TransifyAPI.smoothSentence(this.sentenceTokens, this.sessionId);
      this.smoothedSentence = (res && res.sentence) ? res.sentence : window.TransifyAPI.localSmoothSentence(this.sentenceTokens);
      this.renderSentenceText();
    }, 280);
  },

  renderSentence() {
    const chips = document.getElementById('sentence-chips');
    const countBadge = document.getElementById('sentence-token-count');
    if (countBadge) {
      const n = this.sentenceTokens.length;
      countBadge.textContent = `${n} ${n === 1 ? 'token' : 'tokens'}`;
    }
    if (!chips) return;

    if (!this.sentenceTokens.length) {
      chips.textContent = '';
      const empty = document.createElement('span');
      empty.className = 'sentence-empty';
      empty.textContent = 'Confirmed signs and spelled words appear here.';
      chips.appendChild(empty);
      this.renderSentenceText();
      return;
    }

    chips.textContent = '';
    this.sentenceTokens.forEach((tok, i) => {
      if (i > 0) {
        const plus = document.createElement('span');
        plus.className = 'token-plus';
        plus.setAttribute('aria-hidden', 'true');
        plus.textContent = '+';
        chips.appendChild(plus);
      }
      const chip = document.createElement('span');
      chip.className = 'token-chip';

      const lbl = document.createElement('span');
      lbl.textContent = tok;

      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'token-remove';
      rmBtn.setAttribute('aria-label', `Remove ${tok}`);
      rmBtn.textContent = '×';
      rmBtn.addEventListener('click', () => this.removeToken(i));

      chip.append(lbl, rmBtn);
      chips.appendChild(chip);
    });

    this.renderSentenceText();
  },

  renderSentenceText() {
    const el = document.getElementById('sentence-text');
    if (!el) return;
    if (this.smoothedSentence) {
      el.textContent = this.smoothedSentence;
      el.classList.remove('is-placeholder');
    } else if (this.sentenceTokens.length) {
      el.textContent = window.TransifyAPI.localSmoothSentence(this.sentenceTokens);
      el.classList.remove('is-placeholder');
    } else {
      el.textContent = 'Your smoothed sentence will appear here…';
      el.classList.add('is-placeholder');
    }
  }
};
