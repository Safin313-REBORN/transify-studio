/* ==========================================================================
   Transify — Bootstrap Entry Point
   ========================================================================== */

document.addEventListener('DOMContentLoaded', () => {
  window.TransifyUI.initTheme();
  window.TransifyHome.init();
  window.TransifySign.init();
  window.TransifyBraille.init();

  // Probe backend availability silently on load
  if (window.TransifyAPI && typeof window.TransifyAPI.probeBackend === 'function') {
    window.TransifyAPI.probeBackend().catch(() => {});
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
