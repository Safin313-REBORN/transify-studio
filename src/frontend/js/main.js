/* ==========================================================================
   Transify — Bootstrap Entry Point
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  window.TransifyUI.initTheme();
  window.TransifyHome.init();
  window.TransifySign.init();
  window.TransifyBraille.init();

  // Update Left Rail engine status LED from live backend health probe
  if (window.TransifyAPI && typeof window.TransifyAPI.probeBackend === 'function') {
    window.TransifyAPI.probeBackend().then((online) => {
      const led = document.getElementById('rail-status-led');
      const wrap = document.getElementById('rail-status-wrap');
      if (led) {
        led.classList.toggle('is-online', Boolean(online));
        led.classList.toggle('is-offline', !online);
      }
      if (wrap) {
        wrap.setAttribute('data-tooltip', online ? 'Backend Online' : 'Preview / Standby');
      }
    }).catch(() => {});
  }

  window.TransifyUI.initRouter((route) => {
    // Sync sliding pill indicators when a hidden view becomes visible
    requestAnimationFrame(() => {
      window.TransifyUI.syncNavSlider?.();
      if (route === 'sign') window.TransifySign.syncTabSlider?.();
      if (route === 'braille') window.TransifyBraille.syncTabSlider?.();
    });
    // Stop active Sign webcam cleanly if user navigates away
    if (route !== 'sign' && window.TransifySign.isStreaming) {
      window.TransifySign.stopCamera();
    }
    // Close Braille camera modal if user navigates away
    if (route !== 'braille') {
      window.TransifyBraille.closeCameraModal();
    }
  });
});
