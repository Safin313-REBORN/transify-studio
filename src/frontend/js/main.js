/* ==========================================================================
   Transify — Bootstrap Entry Point
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  window.TransifyUI.initTheme();
  window.TransifyHome.init();
  window.TransifySign.init();
  window.TransifyBraille.init();

  // Warm up backend silently on load and reflect real readiness on Home badge
  if (window.TransifyAPI && typeof window.TransifyAPI.warmUpBackend === 'function') {
    window.TransifyAPI.warmUpBackend((state) => {
      const badge = document.querySelector('.folio-status-badge');
      const label = badge?.querySelector('span');
      if (!badge || !label) return;
      if (state === 'online') {
        badge.className = 'badge badge-confirmed folio-status-badge';
        label.textContent = 'SYSTEM READY';
      } else if (state === 'warming') {
        badge.className = 'badge badge-analyzing folio-status-badge';
        label.textContent = 'CONNECTING…';
      } else {
        badge.className = 'badge badge-danger folio-status-badge';
        label.textContent = 'SERVER SLEEPING';
      }
    }).catch(() => {});
  }

  window.TransifyUI.initRouter((route) => {
    requestAnimationFrame(() => {
      window.TransifyUI.syncNavSlider?.();
      if (route === 'sign') window.TransifySign.syncTabSlider?.();
      if (route === 'braille') window.TransifyBraille.syncTabSlider?.();
    });
    if (route !== 'sign' && window.TransifySign.isStreaming) {
      window.TransifySign.stopCamera();
    }
    if (route !== 'braille') {
      window.TransifyBraille.closeCameraModal();
    }
  });
});
