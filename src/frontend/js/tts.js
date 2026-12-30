/* ==========================================================================
   Transify — Shared Text-to-Speech (TTS) Service
   Primary: window.speechSynthesis | Fallback: POST /api/tts (bn-BD / unsupported)
   Drives the 3-bar equalizer state (.is-speaking) on the triggering button.
   ========================================================================== */

window.TransifyTTS = {
  activeBtn: null,
  currentAudio: null,
  simTimer: null,
  audioCache: new Map(),
  MAX_CACHE: 50,

  stop() {
    if (this.simTimer) {
      clearTimeout(this.simTimer);
      this.simTimer = null;
    }
    if (this.currentAudio) {
      try { this.currentAudio.pause(); } catch (_) {}
      this.currentAudio = null;
    }
    if ('speechSynthesis' in window) {
      try { window.speechSynthesis.cancel(); } catch (_) {}
    }
    if (this.activeBtn) {
      this.activeBtn.classList.remove('is-speaking');
      this.activeBtn = null;
    }
  },

  async speak(text, triggerBtn = null, langHint = null) {
    const clean = String(text || '').trim();
    if (!clean) {
      window.TransifyUI.toast('No text available to speak.', 'warning');
      return;
    }

    this.stop();
    if (triggerBtn) {
      this.activeBtn = triggerBtn;
      triggerBtn.classList.add('is-speaking');
    }

    const hasBengali = /[\u0980-\u09FF]/.test(clean);
    const targetLang = langHint || (hasBengali ? 'bn-BD' : 'en-US');

    const cleanup = () => {
      if (this.activeBtn === triggerBtn && triggerBtn) {
        triggerBtn.classList.remove('is-speaking');
        this.activeBtn = null;
      }
    };

    window.TransifyUI.announce(`Speaking: ${clean}`);

    // If Bengali or browser lacks speechSynthesis, try POST /api/tts first
    const canSpeakNative = 'speechSynthesis' in window;
    const voices = canSpeakNative ? window.speechSynthesis.getVoices() : [];
    const hasBnVoice = voices.some(v => v.lang && v.lang.toLowerCase().startsWith('bn'));

    if ((targetLang.toLowerCase().startsWith('bn') && !hasBnVoice) || !canSpeakNative) {
      const cacheKey = `${targetLang}:${clean}`;
      let audioSrc = this.audioCache.get(cacheKey) || null;
      if (!audioSrc) {
        const serverRes = await window.TransifyAPI.serverTTS(clean, targetLang);
        audioSrc = serverRes && (serverRes.audio_data_uri || serverRes.audio_uri || serverRes.audio_url);
        if (audioSrc) {
          if (this.audioCache.size >= this.MAX_CACHE) {
            const firstKey = this.audioCache.keys().next().value;
            this.audioCache.delete(firstKey);
          }
          this.audioCache.set(cacheKey, audioSrc);
        }
      }
      if (audioSrc) {
        try {
          const audio = new Audio(audioSrc);
          this.currentAudio = audio;
          audio.onended = cleanup;
          audio.onerror = cleanup;
          await audio.play();
          return;
        } catch (_) {
          cleanup();
          return;
        }
      }
    }

    if (canSpeakNative) {
      try {
        const startedAt = Date.now();
        const utter = new SpeechSynthesisUtterance(clean);
        utter.lang = targetLang;
        utter.rate = 0.96;
        utter.onend = cleanup;
        utter.onerror = () => {
          // Keep subtle visual equalizer briefly if browser lacks audio output device
          const elapsed = Date.now() - startedAt;
          if (elapsed < 600) {
            this.simTimer = setTimeout(cleanup, 650 - elapsed);
          } else {
            cleanup();
          }
        };
        window.speechSynthesis.speak(utter);
        // Safety timeout in headless browsers where onend may not fire
        this.simTimer = setTimeout(cleanup, Math.min(4000, Math.max(1200, clean.length * 75)));
        return;
      } catch (_) {
        // Fall through
      }
    }

    // Visual fallback when no speech engine is available
    this.simTimer = setTimeout(cleanup, 1200);
  }
};
