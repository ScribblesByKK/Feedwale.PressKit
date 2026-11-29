(() => {
  const root = document.querySelector('.carousel');
  if (!root) return;
  const track = root.querySelector('.track');
  const slides = [...track.children];
  const dots = [...root.querySelectorAll('.dots button')];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  let i = 0, timer = null;

  let busy = false, busyTimer = null;
  const lock = (ms) => { busy = true; clearTimeout(busyTimer); busyTimer = setTimeout(() => { busy = false; }, ms); };
  const go = (behavior) => {
    const left = i * track.clientWidth;
    if (behavior === 'smooth' && 'scrollBehavior' in track.style) { track.style.scrollBehavior = 'smooth'; track.scrollLeft = left; return; }
    track.style.scrollBehavior = 'auto'; track.scrollLeft = left; track.style.scrollBehavior = '';
  };
  const show = (n) => {
    const next = (n + slides.length) % slides.length;
    if (next === i) return;
    const adjacent = Math.abs(next - i) === 1;
    i = next; mark();
    if (adjacent) { lock(700); go(reduce.matches ? 'auto' : 'smooth'); return; }
    // Wrap-around or a far jump: fade out, jump instantly, fade in (no rewind through every slide).
    lock(500);
    track.style.opacity = '0';
    setTimeout(() => { go('auto'); track.style.opacity = '1'; }, 200);
  };
  const mark = () => dots.forEach((d, k) => d.setAttribute('aria-current', k === i));
  track.addEventListener('scroll', () => {
    if (busy) return;
    const n = Math.round(track.scrollLeft / track.clientWidth);
    if (n !== i) { i = n; mark(); }
  }, { passive: true });
  dots.forEach((d, k) => d.addEventListener('click', () => { show(k); restart(); }));
  root.querySelector('.prev').addEventListener('click', () => { show(i - 1); restart(); });
  root.querySelector('.next').addEventListener('click', () => { show(i + 1); restart(); });
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') { show(i - 1); restart(); }
    if (e.key === 'ArrowRight') { show(i + 1); restart(); }
  });

  const stop = () => { clearInterval(timer); timer = null; };
  const start = () => { if (!reduce.matches && !timer) timer = setInterval(() => show(i + 1), 5000); };
  const restart = () => { stop(); start(); };
  root.addEventListener('mouseenter', stop);
  root.addEventListener('mouseleave', start);
  root.addEventListener('focusin', stop);
  root.addEventListener('focusout', start);
  root.addEventListener('touchstart', stop, { passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  addEventListener('resize', () => go('auto'));
  mark(); start();
})();
