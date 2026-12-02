(() => {
  const imgs = [...document.querySelectorAll('.carousel .slide img')];
  if (!imgs.length || !window.HTMLDialogElement) return;
  const dots = [...document.querySelectorAll('.carousel .dots button')];
  const L = document.querySelector('.carousel').dataset; // localized labels set by the page

  const dlg = document.createElement('dialog');
  dlg.className = 'lb';
  dlg.setAttribute('aria-label', L.viewer || 'Screenshot viewer');
  dlg.innerHTML =
    '<div class="lb-stage"><img alt="" draggable="false"></div>' +
    '<div class="lb-count" aria-live="polite"></div><p class="lb-cap"></p>' +
    '<button type="button" class="lb-btn lb-close" aria-label="' + (L.close || 'Close') + '">&times;</button>' +
    '<button type="button" class="lb-btn lb-prev" aria-label="' + (L.prev || 'Previous screenshot') + '">&#8249;</button>' +
    '<button type="button" class="lb-btn lb-next" aria-label="' + (L.next || 'Next screenshot') + '">&#8250;</button>';
  document.body.appendChild(dlg);
  const stage = dlg.querySelector('.lb-stage');
  const pic = stage.querySelector('img');
  const count = dlg.querySelector('.lb-count');
  const cap = dlg.querySelector('.lb-cap');

  let i = 0, zoomed = false;
  const setZoom = (on) => {
    zoomed = on;
    dlg.classList.toggle('zoomed', on);
    if (on) { stage.scrollLeft = (stage.scrollWidth - stage.clientWidth) / 2; stage.scrollTop = (stage.scrollHeight - stage.clientHeight) / 2; }
  };
  const render = () => {
    const src = imgs[i];
    pic.src = src.currentSrc || src.src;
    pic.alt = src.alt;
    cap.textContent = '';
    if (src.dataset.eyebrow) { const b = document.createElement('b'); b.textContent = src.dataset.eyebrow; cap.append(b, ' ' + src.dataset.title); }
    else cap.textContent = src.alt;
    count.textContent = (i + 1) + ' / ' + imgs.length;
    setZoom(false);
    [i - 1, i + 1].forEach((n) => { const s = imgs[(n + imgs.length) % imgs.length]; new Image().src = s.src; });
  };
  const show = (n) => { i = (n + imgs.length) % imgs.length; render(); };
  const open = (n) => {
    i = n; render();
    document.documentElement.style.overflow = 'hidden';
    dlg.showModal();
  };

  imgs.forEach((im, k) => {
    im.tabIndex = 0;
    im.addEventListener('click', () => open(k));
    im.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(k); } });
  });

  dlg.querySelector('.lb-close').addEventListener('click', () => dlg.close());
  dlg.querySelector('.lb-prev').addEventListener('click', () => show(i - 1));
  dlg.querySelector('.lb-next').addEventListener('click', () => show(i + 1));
  dlg.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') show(i - 1);
    else if (e.key === 'ArrowRight') show(i + 1);
  });
  dlg.addEventListener('close', () => {
    document.documentElement.style.overflow = '';
    if (dots[i]) dots[i].click(); // bring the page carousel to the slide that was being viewed
  });

  // Tap the image to zoom (pan by scrolling); tap the dark area to close; swipe to flip.
  let sx = 0, sy = 0, moved = false;
  stage.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; moved = false; });
  stage.addEventListener('pointerup', (e) => {
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 10 || Math.abs(dy) > 10) moved = true;
    if (!zoomed && moved && Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) show(dx < 0 ? i + 1 : i - 1);
  });
  stage.addEventListener('click', (e) => {
    if (moved) return;
    if (e.target === pic) setZoom(!zoomed);
    else dlg.close();
  });
})();
