/* ==========================================================================
   Transify Assistive Diagnostic Studio — Runtime Environment Configuration
   Automatically uses same-origin '' on localhost / 127.0.0.1.
   On production deployments, points to PROD_API_BASE_URL.
   ========================================================================== */
(function () {
  const host = window.location.hostname;
  const isLocal = host === 'localhost' || host === '127.0.0.1' || host === '';
  const PROD_API_BASE_URL = 'https://transify-studio-api.onrender.com';

  window.TRANSIFY_CONFIG = {
    API_BASE_URL: isLocal ? '' : PROD_API_BASE_URL
  };

  // CSP-safe activation of non-render-blocking Google Fonts stylesheet
  const gfonts = document.getElementById('gfonts-link');
  if (gfonts) {
    const activate = () => { gfonts.media = 'all'; };
    if (gfonts.sheet) activate();
    else {
      gfonts.addEventListener('load', activate, { once: true });
      setTimeout(activate, 1500);
    }
  }
})();
