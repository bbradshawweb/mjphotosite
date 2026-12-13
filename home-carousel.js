'use strict';

(() => {
  const slides = [...document.querySelectorAll('.mj-slide')];
  if (slides.length < 2) return;

  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let timer;
  let sequence = 0;

  function schedule() {
    clearTimeout(timer);
    const request = ++sequence;
    if (!motion.matches && !document.hidden) {
      timer = setTimeout(() => advance(request), 4800);
    }
  }

  async function advance(request) {
    const next = (current + 1) % slides.length;
    const img = slides[next].querySelector('img');
    if (img.dataset.src) {
      img.loading = 'eager';
      img.src = img.dataset.src;
    }
    try {
      await img.decode();
    } catch {
      return;
    }
    if (request !== sequence || motion.matches || document.hidden) return;
    delete img.dataset.src;
    slides[current].classList.remove('active');
    slides[next].classList.add('active');
    current = next;
    schedule();
  }

  motion.addEventListener('change', schedule);
  document.addEventListener('visibilitychange', schedule);
  schedule();
})();
