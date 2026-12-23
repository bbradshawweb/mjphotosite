'use strict';

(() => {
  const storageKey = 'mj_campaign_attribution';
  const sitePages = new Set(['/', '/index.html', '/packages.html', '/book.html', '/quote.html', '/confirmation.html']);
  const guides = new Set([
    '/utah-county-family-photographer.html',
    '/utah-county-engagement-photographer.html',
    '/utah-county-photo-locations.html'
  ]);
  const clickIds = new Set(['fbclid', 'gclid', 'dclid', 'gbraid', 'wbraid', 'msclkid', 'ttclid']);
  const campaignKeys = new Set(['campaign_id', 'adset_id', 'ad_id', 'placement', 'site_source_name']);

  function readTags(params) {
    const tags = {};
    for (const [key, value] of params) {
      if (key === 'utm_entry_guide') continue; // Reserved for internal quote reporting.
      if (!/^utm_[a-z][a-z0-9_]{0,29}$/.test(key) && !campaignKeys.has(key) && !clickIds.has(key)) continue;
      if (!value.trim() || value.length > 500 || /[\u0000-\u001f\u007f]/.test(value)) continue;
      tags[key] ??= value;
    }
    return tags;
  }

  const incoming = readTags(new URLSearchParams(window.location.search));
  let tags = incoming;
  try {
    if (Object.keys(incoming).length) {
      sessionStorage.setItem(storageKey, new URLSearchParams(incoming).toString());
    } else {
      tags = readTags(new URLSearchParams(sessionStorage.getItem(storageKey) || ''));
    }
  } catch {
    // Links still carry landing-page tags when browser storage is unavailable.
  }

  // Record a path only. Never store query strings, gallery secrets or referrers here.
  const landingKey = 'mj_quote_landing';
  const path = window.location.pathname;
  // The deployed quote endpoint accepts only the original site paths for landing.
  // Keep the first guide separately and record the first supported page we reach.
  window.mjLandingPage = sitePages.has(path) ? path : '/';
  try {
    const previous = sessionStorage.getItem(landingKey);
    const firstGuide = sessionStorage.getItem('mj_entry_guide');
    if (guides.has(firstGuide)) window.mjEntryGuide = firstGuide;
    else if (!sitePages.has(previous) && guides.has(path)) {
      window.mjEntryGuide = path;
      sessionStorage.setItem('mj_entry_guide', path);
    }
    if (sitePages.has(previous)) window.mjLandingPage = previous;
    else if (sitePages.has(path)) sessionStorage.setItem(landingKey, path);
  } catch {}

  const embed = document.getElementById('mjQuoteForm');
  if (!Object.keys(tags).length) return;

  function addTags(url) {
    for (const [key, value] of Object.entries(tags)) {
      if (!url.searchParams.has(key)) url.searchParams.set(key, value);
    }
    return url.href;
  }

  window.mjTaggedLink = href => addTags(new URL(href, window.location.href));

  for (const link of document.querySelectorAll('a[href]')) {
    const href = link.getAttribute('href');
    if (!href || href.startsWith('#')) continue;
    const url = new URL(link.href);
    if (url.origin === window.location.origin && (sitePages.has(url.pathname) || guides.has(url.pathname))) link.href = addTags(url);
  }

  if (embed) {
    for (const [key, value] of Object.entries(tags)) embed.setAttribute(`data-${key}`, value);
    const fallback = document.getElementById('mjQuoteFallback');
    if (fallback) fallback.href = addTags(new URL(fallback.href));
  }

  // Let the analytics SDKs handle their own click IDs. Use campaign labels for reporting.
  window.mjCampaignTags = Object.fromEntries(Object.entries(tags).filter(([key]) => !clickIds.has(key)));
  for (const [key, value] of Object.entries(window.mjCampaignTags)) window.clarity?.('set', key, value);
})();
