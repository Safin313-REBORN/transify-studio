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
})();
