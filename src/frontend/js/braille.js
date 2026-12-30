/* ==========================================================================
   View 2: Braille Scanner & Translation Studio Controller
   Sub-modes: Optical Scanner | Text to Braille | Alphabet & Reference
   Includes 6-Dot Cell Explorer cross-sync, Camera Viewfinder Modal, IQA,
   TXT/BRF exports, and Bengali Bharati Braille rendering.
   ========================================================================== */

window.TransifyBraille = {
  currentMode: 'scan',
  currentFile: null,
  currentPreviewUrl: null,
  selectedSampleId: null,
  translatedText: '',
  translatedUnicode: '',
  activeCellDots: [],
  dotsToChar: {},
  activeRefCat: 'letters',
  cameraStream: null,
  cameraFacing: 'environment',
  syncedCellIndex: -1,
  sampleFileCache: {},

  init() {
    this.dotsToChar = window.TransifyData.buildDotsLookup();

    this.renderSamples();
    this.renderPresets();
    this.bindEvents();
    this.renderExplorer();
    this.filterReference('letters');

    // Initialize Text-to-Braille with default sample phrase
    const genInput = document.getElementById('braille-generator-input');
    if (genInput) {
      genInput.value = 'Hello Transify';
      this.onGeneratorInput('Hello Transify');
    }
    requestAnimationFrame(() => this.syncTabSlider());
    window.addEventListener('resize', () => this.syncTabSlider());
  },

  syncTabSlider() {
    const active = document.querySelector('.braille-mode-tab.active');
    const slider = document.getElementById('braille-tab-slider');
    window.TransifyUI?.positionPillSlider?.(active, slider);
  },

  bindEvents() {
    // 3 Mode tabs
    document.querySelectorAll('.braille-mode-tab').forEach(tab => {
      tab.addEventListener('click', () => this.switchMode(tab.getAttribute('data-mode')));
    });

    // Dropzone & file input
    const dropzone = document.getElementById('braille-dropzone');
    const fileInput = document.getElementById('braille-file-input');

    document.getElementById('browse-file-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      fileInput?.click();
    });

    document.getElementById('dropzone-clear-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.clearSelectedFile();
    });

    dropzone?.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      fileInput?.click();
    });
    dropzone?.addEventListener('dragover', (e) => {
      e.preventDefault();
      dropzone.classList.add('dragover');
    });
    ['dragleave', 'dragend'].forEach(evt => {
      dropzone?.addEventListener(evt, () => dropzone.classList.remove('dragover'));
    });
    dropzone?.addEventListener('drop', (e) => {
      e.preventDefault();
      dropzone.classList.remove('dragover');
      if (e.dataTransfer?.files?.[0]) this.handleFileSelected(e.dataTransfer.files[0]);
    });
    fileInput?.addEventListener('change', (e) => {
      if (e.target?.files?.[0]) this.handleFileSelected(e.target.files[0]);
    });

    // Camera modal trigger & controls
    document.getElementById('open-braille-camera-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openCameraModal();
    });
    document.getElementById('close-braille-camera-btn')?.addEventListener('click', () => this.closeCameraModal());
    document.getElementById('flip-braille-camera-btn')?.addEventListener('click', () => this.flipCamera());
    document.getElementById('braille-camera-retry-btn')?.addEventListener('click', () => this.startCameraStream());
    document.getElementById('capture-braille-camera-btn')?.addEventListener('click', () => this.captureFrame());
    document.getElementById('braille-camera-modal')?.addEventListener('click', (e) => {
      if (e.target.id === 'braille-camera-modal') this.closeCameraModal();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.getElementById('braille-camera-modal')?.classList.contains('is-open')) {
        this.closeCameraModal();
      }
    });

    // IQA & Translate
    document.getElementById('check-iqa-btn')?.addEventListener('click', () => this.runIQA());
    document.getElementById('translate-braille-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.runTranslate();
    });

    // 6-Dot Cell Explorer
    document.querySelectorAll('#braille-explorer-card [data-dot]').forEach(btn => {
      btn.addEventListener('click', () => {
        const d = parseInt(btn.getAttribute('data-dot'), 10);
        const idx = this.activeCellDots.indexOf(d);
        if (idx >= 0) this.activeCellDots.splice(idx, 1);
        else this.activeCellDots.push(d);
        this.activeCellDots.sort((a, b) => a - b);
        this.renderExplorer();
      });
    });
    document.getElementById('explorer-clear-btn')?.addEventListener('click', () => {
      this.activeCellDots = [];
      this.renderExplorer();
    });
    document.getElementById('explorer-invert-btn')?.addEventListener('click', () => {
      this.activeCellDots = [1, 2, 3, 4, 5, 6].filter(d => !this.activeCellDots.includes(d));
      this.renderExplorer();
    });
    document.getElementById('explorer-random-btn')?.addEventListener('click', () => {
      const letters = 'abcdefghijklmnopqrstuvwxyz'.split('');
      const ch = letters[Math.floor(Math.random() * letters.length)];
      const meta = window.TransifyData.charToBraille[ch];
      this.loadIntoExplorer(meta.dots, ch.toUpperCase(), meta.bn);
    });
    document.getElementById('explorer-pronounce-btn')?.addEventListener('click', (e) => {
      const ch = document.getElementById('explorer-char')?.textContent?.trim();
      if (!ch || ch === '—' || ch === 'Unassigned') {
        window.TransifyUI.toast('Toggle dots to select a valid character first.', 'warning');
        return;
      }
      window.TransifyTTS.speak(ch, e.currentTarget);
    });

    // Translated Document Output Actions
    document.getElementById('braille-speak-btn')?.addEventListener('click', (e) => {
      window.TransifyTTS.speak(this.translatedText, e.currentTarget);
    });
    document.getElementById('braille-copy-text-btn')?.addEventListener('click', () => {
      window.TransifyUI.copyText(this.translatedText, 'Translated text copied.');
    });
    document.getElementById('braille-copy-unicode-btn')?.addEventListener('click', () => {
      window.TransifyUI.copyText(this.translatedUnicode, 'Unicode Braille copied.');
    });
    document.getElementById('braille-download-txt-btn')?.addEventListener('click', () => {
      this.downloadFile(`Transify_Braille_${Date.now()}.txt`, this.translatedText);
    });
    document.getElementById('braille-download-brf-btn')?.addEventListener('click', () => {
      const report = `TRANSIFY BRAILLE TRANSLATION REPORT\nTimestamp: ${new Date().toISOString()}\n\n--- PLAIN TEXT ---\n${this.translatedText}\n\n--- UNICODE BRAILLE ---\n${this.translatedUnicode}\n`;
      this.downloadFile(`Transify_Braille_${Date.now()}.brf`, report);
    });

    // Text-to-Braille Generator
    const genInput = document.getElementById('braille-generator-input');
    genInput?.addEventListener('input', (e) => this.onGeneratorInput(e.target.value));
    document.getElementById('gen-clear-btn')?.addEventListener('click', () => {
      if (genInput) {
        genInput.value = '';
        this.onGeneratorInput('');
      }
    });
    document.getElementById('gen-speak-btn')?.addEventListener('click', (e) => {
      window.TransifyTTS.speak(genInput?.value || '', e.currentTarget);
    });
    document.getElementById('gen-copy-unicode-btn')?.addEventListener('click', () => {
      const text = document.getElementById('gen-unicode-box')?.textContent || '';
      window.TransifyUI.copyText(text === '⠀' ? '' : text, 'Unicode Braille copied.');
    });
    document.getElementById('gen-copy-dots-btn')?.addEventListener('click', () => {
      const text = document.getElementById('gen-formula-text')?.textContent || '';
      window.TransifyUI.copyText(text === 'None' ? '' : text, 'Dot formula copied.');
    });
    document.getElementById('gen-download-brf-btn')?.addEventListener('click', () => {
      const src = genInput?.value || '';
      if (!src.trim()) {
        window.TransifyUI.toast('Enter text before downloading .BRF.', 'warning');
        return;
      }
      const { unicodeStr, formulas } = window.TransifyData.convertTextToBraille(src);
      const report = `TRANSIFY TEXT-TO-BRAILLE DOCUMENT\nSource: ${src}\nGenerated: ${new Date().toISOString()}\n\n${unicodeStr}\n\nDot Formula: ${formulas.join(' ')}\n`;
      this.downloadFile(`Transify_TextToBraille_${Date.now()}.brf`, report);
    });

    // Reference Category Filters
    document.querySelectorAll('.ref-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => this.filterReference(btn.getAttribute('data-cat')));
    });
  },

  switchMode(mode) {
    this.currentMode = mode;
    document.querySelectorAll('.braille-mode-tab').forEach(tab => {
      const active = tab.getAttribute('data-mode') === mode;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
    });
    ['scan', 'generator', 'reference'].forEach(m => {
      document.getElementById(`braille-pane-${m}`)?.classList.toggle('active', m === mode);
    });
    requestAnimationFrame(() => this.syncTabSlider());
    const modeLabels = {
      scan: 'Optical Scanner',
      generator: 'Text to Braille',
      reference: 'Alphabet and Reference'
    };
    window.TransifyUI.announce(`Braille Studio mode: ${modeLabels[mode] || mode}`);
  },

  /* ---------- Preloaded Samples ---------- */
  renderSamples() {
    const grid = document.getElementById('braille-samples-grid');
    if (!grid) return;

    grid.innerHTML = window.TransifyData.brailleSamples.map(s => `
      <button type="button" class="sample-chip" data-sample-id="${s.id}">
        <img class="sample-thumb" src="${s.thumbUrl || s.localUrl}" alt="${s.title} sample preview" loading="lazy" decoding="async">
        <span class="sample-info">
          <span class="sample-name">${s.title}</span>
          <span class="sample-meta">${s.meta}</span>
        </span>
      </button>
    `).join('');

    grid.querySelectorAll('.sample-chip').forEach(btn => {
      btn.addEventListener('click', () => this.loadSample(btn.getAttribute('data-sample-id')));
    });
  },

  async loadSample(sampleId) {
    const sample = window.TransifyData.brailleSamples.find(s => s.id === sampleId);
    if (!sample) return;

    if (this.sampleFileCache[sampleId]) {
      this.selectedSampleId = sample.id;
      this.handleFileSelected(this.sampleFileCache[sampleId], sample.id);
      return;
    }

    try {
      let res = await fetch(sample.localUrl);
      if (!res.ok) {
        const online = await window.TransifyAPI.probeBackend();
        if (online) {
          res = await fetch(window.TransifyAPI.resolveUrl(sample.apiUrl));
        }
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const file = new File([blob], sample.filename, { type: blob.type || 'image/png' });
      this.sampleFileCache[sampleId] = file;
      this.selectedSampleId = sample.id;
      this.handleFileSelected(file, sample.id);
    } catch (err) {
      window.TransifyUI.toast(`Could not load sample ${sample.title}.`, 'danger');
    }
  },

  /* ---------- File Handling & Preview ---------- */
  handleFileSelected(file, sampleId = null) {
    if (!file.type.startsWith('image/')) {
      window.TransifyUI.toast('Select a valid JPEG, PNG, or WebP image.', 'warning');
      return;
    }

    this.currentFile = file;
    this.selectedSampleId = sampleId;

    document.querySelectorAll('.sample-chip').forEach(c => {
      c.classList.toggle('is-selected', c.getAttribute('data-sample-id') === sampleId);
    });

    if (this.currentPreviewUrl) URL.revokeObjectURL(this.currentPreviewUrl);
    this.currentPreviewUrl = URL.createObjectURL(file);

    const dropzone = document.getElementById('braille-dropzone');
    dropzone?.classList.add('has-file');
    document.getElementById('dropzone-title').textContent = 'Image ready for IQA & translation';
    document.getElementById('dropzone-thumb').src = this.currentPreviewUrl;
    document.getElementById('dropzone-file-name').textContent = file.name;
    document.getElementById('dropzone-file-size').textContent = `${(file.size / 1024).toFixed(1)} KB`;
    document.getElementById('translate-braille-btn').disabled = false;

    this.resetTranslationReport('Image loaded — click Translate Image to decode.', 'READY');
    this.hideIQA();
    window.TransifyUI.toast(`Loaded ${file.name}. Run IQA or Translate Image.`, 'info');
  },

  resetTranslationReport(message = 'Load a calibration plate or upload an image above to generate a translation report.', badgeText = 'STANDBY') {
    this.translatedText = '';
    this.translatedUnicode = '';
    const outBox = document.getElementById('braille-text-output');
    if (outBox) {
      outBox.textContent = message;
      outBox.classList.add('is-placeholder');
    }
    document.getElementById('braille-raw-unicode-box')?.classList.remove('is-visible');
    document.getElementById('braille-coverage-wrap')?.classList.remove('is-visible');
    const strip = document.getElementById('braille-telemetry-strip');
    if (strip) {
      strip.textContent = '';
      const b = document.createElement('span');
      b.className = 'badge mono';
      b.id = 'braille-ready-badge';
      b.textContent = badgeText;
      strip.appendChild(b);
    }
    [
      'braille-speak-btn',
      'braille-copy-text-btn',
      'braille-copy-unicode-btn',
      'braille-download-txt-btn',
      'braille-download-brf-btn'
    ].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = true;
    });
  },

  clearSelectedFile() {
    this.currentFile = null;
    this.selectedSampleId = null;
    if (this.currentPreviewUrl) {
      URL.revokeObjectURL(this.currentPreviewUrl);
      this.currentPreviewUrl = null;
    }
    const fi = document.getElementById('braille-file-input');
    if (fi) fi.value = '';
    document.getElementById('braille-dropzone')?.classList.remove('has-file');
    document.getElementById('dropzone-title').textContent = 'Drop a Braille photograph or browse';
    document.getElementById('translate-braille-btn').disabled = true;
    document.querySelectorAll('.sample-chip').forEach(c => c.classList.remove('is-selected'));
    this.resetTranslationReport();
    this.hideIQA();
  },

  /* ---------- Camera Viewfinder Modal ---------- */
  openCameraModal() {
    const modal = document.getElementById('braille-camera-modal');
    if (!modal) return;
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    this.startCameraStream();
  },

  async startCameraStream() {
    const video = document.getElementById('braille-camera-video');
    const errBox = document.getElementById('braille-camera-error');
    errBox?.classList.remove('is-visible');

    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach(t => t.stop());
      this.cameraStream = null;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: this.cameraFacing, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false
      });
      this.cameraStream = stream;
      if (video) {
        video.srcObject = stream;
        await video.play();
      }
    } catch (err) {
      const errText = document.getElementById('braille-camera-error-text');
      if (errText) errText.textContent = err?.message || 'Camera permission denied or no camera device detected.';
      errBox?.classList.add('is-visible');
    }
  },

  flipCamera() {
    this.cameraFacing = this.cameraFacing === 'environment' ? 'user' : 'environment';
    window.TransifyUI.toast(`Camera switched to ${this.cameraFacing === 'environment' ? 'rear' : 'front'} lens.`, 'info');
    this.startCameraStream();
  },

  captureFrame() {
    const video = document.getElementById('braille-camera-video');
    const canvas = document.getElementById('braille-camera-canvas');
    if (!video || !canvas || !this.cameraStream || !video.videoWidth) {
      window.TransifyUI.toast('Camera feed is not active yet.', 'warning');
      return;
    }
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d').drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const file = new File([blob], `braille_capture_${Date.now()}.jpg`, { type: 'image/jpeg' });
      this.closeCameraModal();
      this.handleFileSelected(file);
      this.runTranslate();
    }, 'image/jpeg', 0.92);
  },

  closeCameraModal() {
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach(t => t.stop());
      this.cameraStream = null;
    }
    const video = document.getElementById('braille-camera-video');
    if (video) video.srcObject = null;
    const modal = document.getElementById('braille-camera-modal');
    modal?.classList.remove('is-open');
    modal?.setAttribute('aria-hidden', 'true');
  },

  /* ---------- IQA Pre-Flight Check ---------- */
  async runIQA() {
    if (!this.currentFile) {
      window.TransifyUI.toast('Load a sample or upload a Braille photo first.', 'warning');
      return;
    }
    const btn = document.getElementById('check-iqa-btn');
    const prevLabel = btn ? btn.textContent : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Checking…';
    }
    try {
      const res = await window.TransifyAPI.checkBrailleIQA(this.currentFile);
      this.renderIQA(res);
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = prevLabel || 'Check Quality (IQA)';
      }
    }
  },

  hideIQA() {
    const banner = document.getElementById('braille-iqa-banner');
    banner?.classList.remove('is-visible', 'is-pass', 'is-fail');
    const badge = document.getElementById('iqa-status-badge');
    if (badge) {
      badge.className = 'badge mono';
      badge.textContent = '—';
    }
    const metricsRow = document.getElementById('iqa-metrics-row');
    if (metricsRow) metricsRow.textContent = '';
    const note = document.getElementById('iqa-banner-note');
    if (note) note.textContent = '';
  },

  renderIQA(data) {
    const banner = document.getElementById('braille-iqa-banner');
    const title = document.getElementById('iqa-banner-title');
    const badge = document.getElementById('iqa-status-badge');
    const metricsRow = document.getElementById('iqa-metrics-row');
    const note = document.getElementById('iqa-banner-note');
    if (!banner) return;

    const pass = Boolean(data.accepted ?? data.is_usable);
    const m = data.metrics || {};
    const sharp = m.laplacian_variance ?? m.blur_variance;
    const bright = m.mean_intensity ?? m.mean_brightness;

    banner.className = `iqa-banner is-visible ${pass ? 'is-pass' : 'is-fail'}`;
    if (title) title.textContent = pass ? 'Image Quality Assessment: Passed' : 'Image Quality Assessment: Failed';
    if (badge) {
      badge.className = `badge ${pass ? 'badge-confirmed' : 'badge-danger'}`;
      badge.textContent = pass ? 'PASSED' : 'FAILED';
    }
    if (metricsRow) {
      metricsRow.textContent = '';
      const items = [];
      if (sharp !== undefined) items.push(`Sharpness: ${Number(sharp).toFixed(1)}`);
      if (bright !== undefined) items.push(`Brightness: ${Number(bright).toFixed(1)}`);
      if (m.resolution) items.push(`Resolution: ${String(m.resolution)}`);
      items.forEach(txt => {
        const pill = document.createElement('span');
        pill.className = 'iqa-metric-pill tabular';
        pill.textContent = txt;
        metricsRow.appendChild(pill);
      });
    }
    if (note) {
      note.textContent = pass
        ? (data.remediation_guidance || 'Image quality is optimal for 6-dot Braille OCR.')
        : `${data.rejection_reason || 'Insufficient quality.'} ${data.remediation_guidance || ''}`.trim();
    }

    window.TransifyUI.announce(pass ? 'Image quality passed.' : `Image quality failed: ${data.rejection_reason}`);
  },

  /* ---------- Optical Translation ---------- */
  async runTranslate() {
    if (!this.currentFile) {
      window.TransifyUI.toast('Select a Braille photograph or test sample first.', 'warning');
      return;
    }

    const btn = document.getElementById('translate-braille-btn');
    const lbl = document.getElementById('translate-btn-label');
    const outBox = document.getElementById('braille-text-output');
    if (btn) btn.disabled = true;
    if (lbl) lbl.textContent = 'Analyzing Dots…';
    if (outBox) {
      outBox.textContent = 'Translating Braille image…';
      outBox.classList.add('is-placeholder');
    }

    const standard = document.getElementById('braille-standard-select')?.value || 'ueb1';
    const invert = Boolean(document.getElementById('braille-invert-contrast')?.checked);

    try {
      const res = await window.TransifyAPI.translateBraille(this.currentFile, standard, invert);
      if (!res || !res.success) {
        const err = res?.error || {};
        this.translatedText = '';
        this.translatedUnicode = '';
        if (outBox) {
          outBox.textContent = 'Translation failed — see Image Quality Assessment above.';
          outBox.classList.add('is-placeholder');
        }
        document.getElementById('braille-raw-unicode-box')?.classList.remove('is-visible');
        document.getElementById('braille-coverage-wrap')?.classList.remove('is-visible');
        [
          'braille-speak-btn',
          'braille-copy-text-btn',
          'braille-copy-unicode-btn',
          'braille-download-txt-btn',
          'braille-download-brf-btn'
        ].forEach(id => {
          const b = document.getElementById(id);
          if (b) b.disabled = true;
        });
        this.renderIQA({
          accepted: false,
          rejection_reason: err.rejection_reason || res?.detail || 'Could not translate Braille image.',
          metrics: err.metrics || {},
          remediation_guidance: err.user_guidance || 'Ensure even directional lighting and retry.'
        });
        window.TransifyUI.toast('Translation rejected by quality check.', 'danger');
        return;
      }

      const d = res.data;
      this.translatedText = d.text || '';
      const { unicodeStr } = window.TransifyData.convertTextToBraille(this.translatedText);
      this.translatedUnicode = unicodeStr;

      // Update output box
      if (outBox) {
        outBox.textContent = this.translatedText;
        outBox.classList.remove('is-placeholder');
      }

      // Raw Unicode strip
      document.getElementById('braille-unicode-output').textContent = this.translatedUnicode;
      document.getElementById('braille-raw-unicode-box')?.classList.add('is-visible');

      // Telemetry pills
      const cov = d.read_coverage || { percentage: 100, confident_cells: d.cell_count || 0, total_cells: d.cell_count || 0 };
      const strip = document.getElementById('braille-telemetry-strip');
      if (strip) {
        const covCls = cov.percentage >= 95 ? 'badge-confirmed' : (cov.percentage >= 80 ? 'badge-analyzing' : 'badge-danger');
        strip.innerHTML = `
          <span class="badge ${covCls} mono">${cov.percentage.toFixed(1)}% Read</span>
          <span class="badge mono">Conf ${(Number(d.mean_confidence || 0) * 100).toFixed(1)}%</span>
          <span class="badge mono">${d.cell_count || 0} Cells</span>
          <span class="badge mono">${d.line_count || 1} Lines</span>
        `;
      }

      // Coverage progress bar
      const covWrap = document.getElementById('braille-coverage-wrap');
      const covFill = document.getElementById('braille-coverage-fill');
      const covLbl = document.getElementById('braille-coverage-label');
      const covDet = document.getElementById('braille-coverage-detail');
      const barWrap = document.getElementById('braille-coverage-bar-wrap');
      if (covWrap) covWrap.classList.add('is-visible');
      if (covLbl) covLbl.textContent = `${cov.percentage.toFixed(1)}% Read`;
      if (covDet) covDet.textContent = `${cov.confident_cells} / ${cov.total_cells} cells`;
      if (barWrap) barWrap.setAttribute('aria-valuenow', String(Math.round(cov.percentage)));
      if (covFill) {
        covFill.style.width = `${Math.min(100, Math.max(0, cov.percentage))}%`;
        covFill.className = 'coverage-fill';
        if (cov.percentage < 80) covFill.classList.add('bad');
        else if (cov.percentage < 95) covFill.classList.add('warn');
      }

      // Also display IQA passed banner
      this.renderIQA({ accepted: true, metrics: d.qa_metrics || {} });

      // Enable 5 output buttons
      [
        'braille-speak-btn',
        'braille-copy-text-btn',
        'braille-copy-unicode-btn',
        'braille-download-txt-btn',
        'braille-download-brf-btn'
      ].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.disabled = false;
      });

      window.TransifyUI.toast('Braille translation complete.', 'success');
      window.TransifyUI.announce(`Translation complete: ${this.translatedText}`);
    } finally {
      if (btn) btn.disabled = !this.currentFile;
      if (lbl) lbl.textContent = 'Translate Image';
    }
  },

  /* ---------- Interactive 6-Dot Cell Explorer ---------- */
  loadIntoExplorer(dots, charLabel = null, bengaliLabel = null) {
    this.activeCellDots = dots.filter(d => d >= 1 && d <= 6).sort((a, b) => a - b);
    this.renderExplorer(charLabel, bengaliLabel);
    const dotDesc = this.activeCellDots.length ? `dots ${this.activeCellDots.join(', ')}` : 'no dots';
    window.TransifyUI.announce(`Loaded ${charLabel || 'cell'} with ${dotDesc} into 6-dot explorer.`);
  },

  renderExplorer(overrideChar = null, overrideBn = null) {
    document.querySelectorAll('#braille-explorer-card [data-dot]').forEach(btn => {
      const d = parseInt(btn.getAttribute('data-dot'), 10);
      const on = this.activeCellDots.includes(d);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    const key = this.activeCellDots.join('');
    const unicode = window.TransifyData.dotsToUnicode(this.activeCellDots);
    const cp = unicode.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0');

    let ch = overrideChar;
    let bn = overrideBn;
    if (!ch) {
      const match = this.dotsToChar[key];
      if (match) {
        ch = match.char.toUpperCase();
        bn = match.meta.bn || '–';
      } else if (!this.activeCellDots.length) {
        ch = '—';
        bn = '—';
      } else {
        ch = 'Unassigned';
        bn = '–';
      }
    }

    document.getElementById('explorer-char').textContent = ch;
    document.getElementById('explorer-dots').textContent = this.activeCellDots.length ? `Dots ${this.activeCellDots.join(', ')}` : 'None';
    document.getElementById('explorer-unicode').textContent = `${unicode} (U+${cp})`;
    document.getElementById('explorer-bengali').textContent = bn || '–';
  },

  /* ---------- Text-to-Braille Generator ---------- */
  renderPresets() {
    const bar = document.getElementById('braille-presets-bar');
    if (!bar) return;
    bar.innerHTML = window.TransifyData.braillePresets.map(p => `
      <button type="button" class="preset-chip ${p.bn ? 'bn' : ''}" data-preset="${p.text}">${p.label}</button>
    `).join('');

    bar.querySelectorAll('.preset-chip').forEach(btn => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-preset');
        const input = document.getElementById('braille-generator-input');
        if (input) {
          input.value = val;
          this.onGeneratorInput(val);
        }
      });
    });
  },

  onGeneratorInput(text) {
    const charCount = document.getElementById('gen-char-count');
    const cellCount = document.getElementById('gen-cell-count');
    const uniBox = document.getElementById('gen-unicode-box');
    const strip = document.getElementById('gen-cells-strip');
    const formulaText = document.getElementById('gen-formula-text');

    if (charCount) charCount.textContent = `${text.length} ${text.length === 1 ? 'character' : 'characters'}`;

    if (!text.trim()) {
      if (cellCount) cellCount.textContent = '0 Braille cells';
      if (uniBox) uniBox.textContent = '⠀';
      if (strip) strip.innerHTML = '<span style="font-size:13px; color: var(--ink-muted);">Type text on the left to render tactile embossed cells.</span>';
      if (formulaText) formulaText.textContent = 'None';
      return;
    }

    const { unicodeStr, cells, formulas } = window.TransifyData.convertTextToBraille(text);
    if (cellCount) cellCount.textContent = `${cells.length} Braille ${cells.length === 1 ? 'cell' : 'cells'}`;
    if (uniBox) uniBox.textContent = unicodeStr;
    if (formulaText) formulaText.textContent = formulas.join(' ') || 'None';

    if (strip) {
      strip.innerHTML = '';
      cells.forEach((cell, idx) => {
        const card = document.createElement('button');
        card.type = 'button';
        card.className = `embossed-cell-card ${cell.isSpace ? 'is-space' : ''}`;
        card.setAttribute('aria-label', cell.isSpace ? 'Space cell' : `Inspect ${cell.char}, dots ${cell.dots.join(', ')}`);

        if (cell.isSpace) {
          const sp = document.createElement('span');
          sp.style.fontSize = '14px';
          sp.style.color = 'var(--ink-muted)';
          sp.textContent = '␣';
          const badge = document.createElement('span');
          badge.className = 'cell-char-badge';
          badge.textContent = '\u00A0';
          card.append(sp, badge);
        } else {
          const dotsWrap = document.createElement('div');
          dotsWrap.className = 'mini-cell-dots';
          dotsWrap.setAttribute('aria-hidden', 'true');
          [1, 4, 2, 5, 3, 6].forEach(d => {
            const dot = document.createElement('span');
            dot.className = `mini-cell-dot${cell.dots.includes(d) ? ' on' : ''}`;
            dotsWrap.appendChild(dot);
          });
          const badge = document.createElement('span');
          badge.className = 'cell-char-badge bn';
          badge.textContent = cell.char;
          card.append(dotsWrap, badge);
          card.addEventListener('click', () => {
            strip.querySelectorAll('.embossed-cell-card').forEach(el => el.classList.remove('is-synced'));
            card.classList.add('is-synced');
            this.loadIntoExplorer(cell.dots, cell.char, cell.bn);
            window.TransifyUI.toast(`Synced "${cell.char}" (Dots ${cell.dots.join(', ')}) to 6-Dot Explorer.`, 'info');
          });
        }
        strip.appendChild(card);
      });
    }
  },

  /* ---------- Alphabet & Reference Encyclopedia ---------- */
  filterReference(cat) {
    this.activeRefCat = cat;
    document.querySelectorAll('.ref-filter-btn').forEach(btn => {
      const on = btn.getAttribute('data-cat') === cat;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    const grid = document.getElementById('braille-ref-grid');
    if (!grid) return;

    const items = [];
    if (cat === 'letters') {
      for (let i = 97; i <= 122; i++) {
        const ch = String.fromCharCode(i);
        const m = window.TransifyData.charToBraille[ch];
        items.push({ char: ch.toUpperCase(), unicode: m.unicode, dots: m.dots, dotLbl: `Dots ${m.dots.join(', ')}`, sub: m.bn ? `বাংলা: ${m.bn}` : '', bn: m.bn || '' });
      }
    } else if (cat === 'numbers') {
      for (let i = 0; i <= 9; i++) {
        const s = String(i);
        const m = window.TransifyData.charToBraille[s];
        items.push({ char: s, unicode: `⠼${m.unicode}`, dots: m.dots, dotLbl: `3-4-5-6 + ${m.dots.join('-')}`, sub: `Number ${s}`, bn: s });
      }
    } else if (cat === 'punct') {
      ['.', ',', ';', ':', '?', '!', '-', "'", '"'].forEach(p => {
        const m = window.TransifyData.charToBraille[p];
        items.push({ char: p, unicode: m.unicode, dots: m.dots, dotLbl: `Dots ${m.dots.join(', ')}`, sub: m.name, bn: m.bn || '' });
      });
    } else if (cat === 'contractions') {
      window.TransifyData.contractions.forEach(c => {
        items.push({ char: c.word, unicode: c.unicode, dots: c.dots, dotLbl: `Dots ${c.dots.join(', ')}`, sub: 'UEB Grade 2', bn: '' });
      });
    } else if (cat === 'bengali') {
      for (const [bnChar, m] of Object.entries(window.TransifyData.bengaliBraille)) {
        items.push({ char: bnChar, unicode: m.unicode, dots: m.dots, dotLbl: `Dots ${m.dots.join(', ')}`, sub: m.roman, bn: bnChar, isBn: true });
      }
    }

    grid.innerHTML = '';
    items.forEach(item => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'ref-card';

      const chEl = document.createElement('span');
      chEl.className = `ref-card-char${item.isBn ? ' bn' : ''}`;
      chEl.textContent = item.char;

      const uniEl = document.createElement('span');
      uniEl.className = 'ref-card-unicode';
      uniEl.setAttribute('aria-hidden', 'true');
      uniEl.textContent = item.unicode;

      const dotsEl = document.createElement('span');
      dotsEl.className = 'ref-card-dots tabular';
      dotsEl.textContent = item.dotLbl;

      const subEl = document.createElement('span');
      subEl.className = `ref-card-sub${cat === 'letters' ? ' bn' : ''}`;
      subEl.textContent = item.sub;

      card.append(chEl, uniEl, dotsEl, subEl);
      card.addEventListener('click', () => {
        this.loadIntoExplorer(item.dots, item.char, item.bn || item.sub);
        window.TransifyTTS.speak(item.char, null, item.isBn ? 'bn-BD' : 'en-US');
        window.TransifyUI.toast(`Loaded "${item.char}" (${item.dotLbl}) into 6-Dot Explorer.`, 'success');
      });
      grid.appendChild(card);
    });
  },

  downloadFile(filename, content) {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    window.TransifyUI.toast(`Downloaded ${filename}`, 'success');
  }
};
