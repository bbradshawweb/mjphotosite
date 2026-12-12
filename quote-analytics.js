'use strict';

(() => {
  const embed = document.getElementById('mjQuoteForm');
  const seen = new Set();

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

    // Forward only event names and a fixed label. Answers and submission IDs
    // stay with Fillout. The first-party page retains the visitor's GA session.
    window.gtag?.('event', 'generate_lead', {form_name: 'quote'});
    window.clarity?.('event', 'quote_submitted');
    window.fbq?.('trackCustom', 'QuoteFormEnded', {page: window.location.pathname});
  });

  document.getElementById('mjQuoteFallback').addEventListener('click', () => {
    window.gtag?.('event', 'quote_form_external_click', {form_name: 'quote'});
    window.clarity?.('event', 'quote_form_external_click');
  });
})();
