'use strict';

(() => {
  const embed = document.getElementById('mjQuoteForm');
  const fallback = document.getElementById('mjQuoteFallback');
  if (!embed || !fallback) return;

  // Native mode removes the legacy embed before this deferred script runs.
  const sdk = document.createElement('script');
  sdk.src = 'https://server.fillout.com/embed/v1/';
  document.head.append(sdk);

  const seen = new Set();
  let started = false;

  function trackStart(method) {
    if (started) return;
    started = true;
    const campaign = window.mjCampaignTags;
    window.gtag?.('event', 'quote_started', {...campaign, form_name: 'quote', quote_method: method});
    window.clarity?.('event', 'quote_started');
    window.fbq?.('trackCustom', 'QuoteFormStarted', {...campaign, page: window.location.pathname, quote_method: method});
  }

  // The form runs in a cross-origin iframe. Detect focus entering it without reading answers.
  window.addEventListener('blur', () => {
    setTimeout(() => {
      const frame = embed.querySelector('iframe[src]');
      if (!document.hidden && frame && document.activeElement === frame) trackStart('embedded');
    }, 0);
  });

  // Fillout emits form_submit after a successful submission. Accept it only
  // from this form's iframe, using the same embed ID check as the Fillout SDK.
  window.addEventListener('message', event => {
    if (event.origin !== 'https://embed.fillout.com' || event.data?.type !== 'form_submit') return;
    const frame = embed.querySelector('iframe[src]');
    if (!frame || event.source !== frame.contentWindow) return;

    const url = new URL(frame.src);
    const embedId = url.searchParams.get('fillout-embed-id');
    if (url.origin !== event.origin || url.pathname !== '/t/' + embed.dataset.filloutId ||
        !embedId || String(event.data.embedId) !== embedId) return;

    const id = event.data.submissionUuid;
    if (typeof id !== 'string' || !id || seen.has(id)) return;
    seen.add(id);

    trackStart('embedded');
    const campaign = window.mjCampaignTags;
    // Answers and submission IDs stay with Fillout.
    window.gtag?.('event', 'generate_lead', {...campaign, form_name: 'quote'});
    window.clarity?.('event', 'quote_submitted');
    const payload = {...campaign, page: window.location.pathname, form_name:'quote', quote_method:'embedded'};
    try { window.fbq?.('trackCustom', 'QuoteFormEnded', payload); } catch {}
    try { window.fbq?.('track', 'Lead', payload); } catch {}
  });

  fallback.addEventListener('click', () => {
    trackStart('external');
    window.gtag?.('event', 'quote_form_external_click', {...window.mjCampaignTags, form_name: 'quote'});
    window.clarity?.('event', 'quote_form_external_click');
  });
})();
