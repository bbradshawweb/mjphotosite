'use strict';

(() => {
  const slides = [...document.querySelectorAll('.mj-slide')];
  const toggle = document.querySelector('.mj-carousel-toggle');
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  let current = 0;
  let playing = !motion.matches;
  let timer;
  let pendingImage;

  function schedule() {
    clearTimeout(timer);
    if (playing && !document.hidden) timer = setTimeout(advance, 4800);
  }

  function advance() {
    const next = (current + 1) % slides.length;
    const img = slides[next].querySelector('img');
    pendingImage = img;
    if (img.dataset.src) {
      img.loading = 'eager';
      img.src = img.dataset.src;
      delete img.dataset.src;
    }
    img.decode().then(() => {
      if (img !== pendingImage || !playing || document.hidden) return;
      slides[current].classList.remove('active');
      slides[next].classList.add('active');
      current = next;
      schedule();
    }).catch(() => {
      if (img === pendingImage) setPlaying(false);
    });
  }

  function setPlaying(value) {
    pendingImage = null;
    playing = value;
    toggle.textContent = playing ? 'Pause slideshow' : 'Play slideshow';
    schedule();
  }

  if (slides.length < 2 || !toggle) return;
  toggle.hidden = false;
  toggle.addEventListener('click', () => setPlaying(!playing));
  motion.addEventListener('change', event => setPlaying(!event.matches));
  document.addEventListener('visibilitychange', () => {
    pendingImage = null;
    schedule();
  });
  setPlaying(playing);
})();
