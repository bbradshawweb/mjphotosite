import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const file = name => new URL('../' + name, import.meta.url);
const read = name => readFileSync(file(name), 'utf8');
const base = 'https://www.malloryjanephotography.com/';
const guides = [
  'utah-county-family-photographer.html',
  'utah-county-engagement-photographer.html',
  'utah-county-photo-locations.html'
];

test('sitemap lists canonical public pages and excludes private and transactional links', () => {
  assert.ok(read('robots.txt').includes('Sitemap: ' + base + 'sitemap.xml'));
  const urls = Array.from(read('sitemap.xml').matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]);
  assert.equal(new Set(urls).size, urls.length);
  for (const page of ['', 'packages.html', 'quote.html', 'book.html', ...guides]) {
    assert.ok(urls.includes(base + page), page);
  }
  for (const url of urls) {
    assert.ok(url.startsWith(base));
    assert.doesNotMatch(url, /[?#]|gallery\.html|confirmation\.html/);
    const html = read(url.slice(base.length) || 'index.html');
    assert.ok(html.includes('<link rel="canonical" href="' + url + '">'), url);
    assert.doesNotMatch(html, /<meta\b[^>]*\b(?:noindex|nosnippet|max-snippet:\s*0)\b/i, url);
  }
});

test('homepage links use the canonical root, including the rendered quote form', () => {
  for (const file of ['index.html', 'packages.html', 'book.html', 'quote.html', 'privacy.html',
    'confirmation.html', 'gallery.html', 'quote-form.js', ...guides]) {
    for (const [, href] of read(file).matchAll(/<a\b[^>]*\bhref=["']([^"']+)["']/gi)) {
      const url = new URL(href, base);
      if (url.origin === new URL(base).origin) assert.notEqual(url.pathname, '/index.html', file);
    }
  }
});

test('each guide is linked, crawlable and has valid local assets and destinations', () => {
  const titles = new Set(), descriptions = new Set();
  for (const page of guides) {
    assert.ok(read('index.html').includes('href="' + page + '"'));
    const html = read(page);
    titles.add(html.match(/<title>(.+)<\/title>/)[1]);
    descriptions.add(html.match(/name="description" content="([^"]+)"/)[1]);
    assert.equal(html.match(/<h1\b/g).length, 1);
    const schema = JSON.parse(html.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
    assert.equal(schema.url, base + page);
    assert.ok(existsSync(file(schema.image.slice(base.length))));
    for (const [, value] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const url = new URL(value, base + page);
      if (url.origin !== new URL(base).origin) continue;
      const name = url.pathname.slice(1) || 'index.html';
      assert.ok(existsSync(file(name)), value);
      if (url.hash && value !== 'quote.html#couples') {
        assert.ok(read(name).includes('id="' + url.hash.slice(1) + '"'), value);
      }
    }
  }
  assert.equal(titles.size, guides.length);
  assert.equal(descriptions.size, guides.length);
  assert.ok(read(guides[0]).includes('href="quote.html?session=family"'));
  assert.ok(read(guides[1]).includes('href="quote.html#couples"'));
});

test('family guide and search description agree with the published package details', () => {
  const family = read(guides[0]);
  const packages = read('packages.html');
  const summary = family.split('id="guide-options">')[1].split('</p>')[0];
  const description = family.match(/name="description" content="([^"]+)"/)[1];
  const schema = JSON.parse(family.match(/<script type="application\/ld\+json">([^<]+)<\/script>/)[1]);
  assert.equal(schema.description, description);
  assert.ok(family.includes('property="og:description" content="' + description + '"'));
  const prices = [];
  for (const id of ['carnation', 'peony', 'iris', 'lily']) {
    const card = packages.split('id="' + id + '">')[1].split('</article>')[0];
    const price = card.match(/class="mj-price">\$(\d+)/)[1];
    const minutes = card.match(/\d+ minutes/)[0];
    const count = card.match(/(\d+\+) edited photos/)[1];
    const option = family.split('href="packages.html#' + id + '">')[1].split('</dd>')[0];
    assert.equal(option.match(/\$(\d+)/)[1], price, id);
    assert.equal(option.match(/\d+ minutes/)[0], minutes, id);
    assert.equal(option.match(/(\d+\+) photos/)[1], count, id);
    prices.push({ price: Number(price), minutes });
  }
  prices.sort((a, b) => a.price - b.price);
  const endpoint = item => '$' + item.price + ' for ' + item.minutes;
  const range = endpoint(prices[0]) + ' to ' + endpoint(prices.at(-1));
  for (const text of [summary, description]) assert.ok(text.includes(range), range);
});

test('shared footers, homepage questions and package cards lead to the planning guides', () => {
  const home = read('index.html');
  const faq = home.match(/<section [^>]*id="planning"[^>]*>([\s\S]*?)<\/section>/)[1];
  const packages = read('packages.html').split('</main>')[0];
  const footerNav = html => html.match(/<footer [^>]*>([\s\S]+?)<\/footer>/)[1]
    .match(/<nav [\s\S]+?<\/nav>/g).join('\n');
  const links = footerNav(home);
  for (const page of ['packages.html','book.html','confirmation.html','quote.html','privacy.html',...guides]) {
    assert.equal(footerNav(read(page)), links, page);
  }
  for (const guide of guides) {
    for (const part of [links, faq, packages]) assert.ok(part.includes('href="' + guide), guide);
  }
  for (const [, href] of (links + faq + packages).matchAll(/href="([^"]+)"/g)) {
    const url = new URL(href, base);
    if (url.origin !== new URL(base).origin) continue;
    const name = url.pathname.slice(1) || 'index.html';
    assert.ok(existsSync(file(name)), href);
    // Booking and quote fragments set form state in JavaScript.
    if (url.hash && !['quote.html','book.html'].includes(name)) {
      assert.ok(read(name).includes('id="' + url.hash.slice(1) + '"'), href);
    }
  }
});

test('campaign parameters survive guide links without contaminating external links or organic attribution', () => {
  const links = [...guides,'quote.html#couples','https://orem.gov/','gallery.html'].map(path => ({
    href: new URL(path, base).href, getAttribute: () => path
  }));
  const window = {location:new URL(base + '?utm_source=meta&fbclid=id&utm_entry_guide=spoof')};
  vm.runInNewContext(read('campaign-attribution.js'), {window, URL, URLSearchParams,
    document:{getElementById:()=>null,querySelectorAll:()=>links}});
  for (const link of links.slice(0,4)) {
    assert.match(link.href, /utm_source=meta&fbclid=id/);
    assert.doesNotMatch(link.href, /spoof/);
  }
  assert.ok(links[3].href.endsWith('#couples'));
  for (const link of links.slice(4)) assert.equal(new URL(link.href).search, '');
});
