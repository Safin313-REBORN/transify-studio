/* ==========================================================================
   Transify — API Client (Direct Live Backend + Cold-Start Handling)
   Wired to all Hand Gesture, Braille, and TTS endpoints.
   Never locks out real backend calls behind a short offline probe timeout.
   ========================================================================== */

window.TransifyAPI = {
  backendState: 'unknown', // 'unknown' | 'warming' | 'online' | 'offline'

  resolveUrl(path) {
    const rawBase = (window.TRANSIFY_CONFIG && window.TRANSIFY_CONFIG.API_BASE_URL) || '';
    const base = String(rawBase).trim().replace(/\/+$/, '');
    if (!base) return path;
    return `${base}${path.startsWith('/') ? path : '/' + path}`;
  },

  async _fetchWithTimeout(url, options = {}, timeoutMs = 20000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(this.resolveUrl(url), { ...options, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  },

  async warmUpBackend(onStatus = null) {
    if (typeof onStatus === 'function') onStatus('warming');
    this.backendState = 'warming';
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await this._fetchWithTimeout('/api/health', { method: 'GET' }, 45000);
        const ct = res.headers.get('content-type') || '';
        if (res.ok && ct.includes('application/json')) {
          this.backendState = 'online';
          if (typeof onStatus === 'function') onStatus('online');
          return true;
        }
      } catch (_) {
        // Render free-tier cold start — retry briefly
      }
      if (attempt < 2) await new Promise(r => setTimeout(r, 2500));
    }
    this.backendState = 'offline';
    if (typeof onStatus === 'function') onStatus('offline');
    return false;
  },

  async probeBackend() {
    if (this.backendState === 'online') return true;
    try {
      const res = await this._fetchWithTimeout('/api/health', { method: 'GET' }, 25000);
      const ct = res.headers.get('content-type') || '';
      if (res.ok && ct.includes('application/json')) {
        this.backendState = 'online';
        return true;
      }
    } catch (_) {
      // Transient cold start or unreachable
    }
    return false;
  },

  async requestJSON(url, options = {}, timeoutMs = 20000) {
    try {
      const res = await this._fetchWithTimeout(url, options, timeoutMs);
      if (res.status === 429) {
        return { success: false, rate_limited: true };
      }
      if (res.status === 502 || res.status === 503 || res.status === 504) {
        this.backendState = 'warming';
        return { success: false, waking_up: true };
      }
      if (!res.ok) return null;
      this.backendState = 'online';
      return await res.json();
    } catch (_) {
      return null;
    }
  },

  /* ---------- Hand Gesture Endpoints ---------- */
  getSignClasses() {
    return this.requestJSON('/api/sign/classes');
  },

  getHagridClasses() {
    return this.requestJSON('/api/sign/hagrid/classes');
  },

  getTwoHandClasses() {
    return this.requestJSON('/api/sign/two-hand/classes');
  },

  getSignCategories() {
    return this.requestJSON('/api/sign/categories');
  },

  async processSignFrame(payload) {
    const data = await this.requestJSON('/api/sign/process_frame', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 15000);
    if (data) return data;
    return {
      success: false,
      hand_detected: false,
      in_roi: false,
      status: 'WAKING',
      waking_up: true,
      display_text: 'Waking up AI server (takes ~20–30s on first use)…'
    };
  },

  async resetSign(sessionId = 'default') {
    await this.requestJSON('/api/sign/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId })
    }, 10000);
    return { success: true };
  },

  async fingerspell(payload) {
    return await this.requestJSON('/api/sign/fingerspell', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }, 12000);
  },

  async resetFingerspell(sessionId = 'default') {
    await this.requestJSON('/api/sign/fingerspell/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId })
    }, 10000);
    return { success: true };
  },

  async smoothSentence(tokens, sessionId = 'default') {
    const data = await this.requestJSON('/api/sign/sentence/smooth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tokens, speak_tts: false, session_id: sessionId })
    }, 15000);
    if (data && data.sentence) return data;
    return {
      success: true,
      sentence: this.localSmoothSentence(tokens),
      source: 'Client Smoother'
    };
  },

  async resetSentence(sessionId = 'default') {
    await this.requestJSON('/api/sign/sentence/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: sessionId })
    }, 10000);
    return { success: true };
  },

  localSmoothSentence(tokens) {
    if (!tokens || !tokens.length) return '';
    const words = [];
    let letterBuf = '';
    for (const raw of tokens) {
      const t = String(raw).trim();
      if (!t) continue;
      if (t.length === 1 && /^[A-Za-z]$/.test(t)) {
        letterBuf += t;
      } else {
        if (letterBuf) {
          words.push(letterBuf.charAt(0).toUpperCase() + letterBuf.slice(1).toLowerCase());
          letterBuf = '';
        }
        words.push(t);
      }
    }
    if (letterBuf) {
      words.push(letterBuf.charAt(0).toUpperCase() + letterBuf.slice(1).toLowerCase());
    }
    const rawStr = words.join(' ').replace(/\s+/g, ' ').trim();
    if (!rawStr) return '';
    const capped = rawStr.charAt(0).toUpperCase() + rawStr.slice(1);
    return /[.!?]$/.test(capped) ? capped : `${capped}.`;
  },

  /* ---------- Braille Endpoints ---------- */
  async listBrailleSamples() {
    const data = await this.requestJSON('/api/samples/braille', {}, 20000);
    if (data && Array.isArray(data.samples)) return data.samples;
    return window.TransifyData.brailleSamples;
  },

  async checkBrailleIQA(file) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = new FormData();
        fd.append('file', file);
        const res = await this._fetchWithTimeout('/api/braille/iqa', { method: 'POST', body: fd }, 45000);
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt === 0) {
          await new Promise(r => setTimeout(r, 3000));
          continue;
        }
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const payload = await res.json();
          if (res.ok) {
            this.backendState = 'online';
            return payload;
          }
          if (res.status === 400 || res.status === 413 || res.status === 415) {
            return {
              accepted: false,
              is_usable: false,
              rejection_reason: payload.detail || 'Upload rejected by security validation.',
              metrics: {},
              remediation_guidance: 'Upload a valid JPEG, PNG, or WebP image under 8 MB.'
            };
          }
        }
        break;
      } catch (_) {
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 2000));
          continue;
        }
      }
    }
    return this.computeLocalIQA(file);
  },

  // Local canvas-based sharpness (Laplacian variance), brightness & resolution fallback
  computeLocalIQA(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        const sampleW = Math.min(320, w);
        const sampleH = Math.max(1, Math.round((h / w) * sampleW));
        const canvas = document.createElement('canvas');
        canvas.width = sampleW;
        canvas.height = sampleH;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, sampleW, sampleH);
        const pixels = ctx.getImageData(0, 0, sampleW, sampleH).data;
        URL.revokeObjectURL(url);

        const gray = new Float32Array(sampleW * sampleH);
        let sum = 0;
        for (let i = 0; i < gray.length; i++) {
          const r = pixels[i * 4];
          const g = pixels[i * 4 + 1];
          const b = pixels[i * 4 + 2];
          const l = 0.299 * r + 0.587 * g + 0.114 * b;
          gray[i] = l;
          sum += l;
        }
        const meanBrightness = sum / gray.length;

        let lapSum = 0;
        let lapSqSum = 0;
        let count = 0;
        for (let y = 1; y < sampleH - 1; y++) {
          for (let x = 1; x < sampleW - 1; x++) {
            const idx = y * sampleW + x;
            const lap =
              gray[idx - 1] + gray[idx + 1] +
              gray[idx - sampleW] + gray[idx + sampleW] -
              4 * gray[idx];
            lapSum += lap;
            lapSqSum += lap * lap;
            count++;
          }
        }
        const lapMean = count ? lapSum / count : 0;
        const lapVar = count ? (lapSqSum / count) - (lapMean * lapMean) : 0;

        const minDim = Math.min(w, h);
        const reasons = [];
        if (minDim < 64) reasons.push(`Resolution too low (${w}×${h}). Minimum dimension is 64px.`);
        if (lapVar < 25) reasons.push(`Image sharpness too low (${lapVar.toFixed(1)} < 25.0). Hold camera steady.`);
        if (meanBrightness < 30) reasons.push(`Image is underexposed (brightness ${meanBrightness.toFixed(1)}). Increase lighting.`);
        if (meanBrightness > 253) reasons.push('Image is washed out. Avoid direct camera flash glare.');

        const accepted = reasons.length === 0;
        resolve({
          accepted,
          is_usable: accepted,
          rejection_reason: accepted ? null : reasons.join(' '),
          metrics: {
            resolution: `${w}x${h}`,
            laplacian_variance: Number(Math.max(0, lapVar).toFixed(1)),
            mean_intensity: Number(meanBrightness.toFixed(1))
          },
          remediation_guidance: accepted
            ? 'Sharpness, illumination, and resolution passed pre-flight checks.'
            : 'Retake using directional side lighting, hold the lens parallel, and avoid direct glare.'
        });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({
          accepted: false,
          is_usable: false,
          rejection_reason: 'Could not decode image file.',
          metrics: {},
          remediation_guidance: 'Select a valid PNG, JPEG, or WebP photograph.'
        });
      };
      img.src = url;
    });
  },

  async translateBraille(file, standard = 'ueb1', invertContrast = false) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('standard', standard);
        fd.append('invert_contrast', String(invertContrast));
        fd.append('speak_tts', 'false');
        const res = await this._fetchWithTimeout('/api/braille/translate', { method: 'POST', body: fd }, 45000);
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt === 0) {
          await new Promise(r => setTimeout(r, 3000));
          continue;
        }
        const ct = res.headers.get('content-type') || '';
        if (ct.includes('application/json')) {
          const payload = await res.json();
          if (res.ok || res.status === 422 || res.status === 400) {
            if (res.ok) this.backendState = 'online';
            return payload;
          }
          if (res.status === 413 || res.status === 415 || res.status === 429) {
            return {
              success: false,
              error: {
                rejection_reason: payload.detail || 'Request rejected.',
                metrics: {},
                user_guidance: 'Upload a valid JPEG, PNG, or WebP image under 8 MB.'
              }
            };
          }
        }
        break;
      } catch (_) {
        if (attempt === 0) {
          await new Promise(r => setTimeout(r, 3000));
          continue;
        }
      }
    }

    return {
      success: false,
      error: {
        rejection_reason: 'AI server is waking up or unreachable.',
        metrics: {},
        user_guidance: 'Please wait a few seconds and click Translate Image again.'
      }
    };
  },

  /* ---------- Shared TTS Endpoint Fallback ---------- */
  async serverTTS(text, lang = 'en-US') {
    try {
      const res = await this._fetchWithTimeout('/api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, voice: lang, speed: 1.0 })
      }, 20000);
      if (!res.ok) return null;
      this.backendState = 'online';
      return await res.json();
    } catch (_) {
      return null;
    }
  }
};
