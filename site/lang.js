// Remember an explicit language choice so the root page stops auto-redirecting to the system language.
document.addEventListener('click', (e) => {
  const a = e.target.closest && e.target.closest('a[data-lang]');
  if (!a) return;
  try { localStorage.setItem('fw-lang', a.dataset.lang); } catch {}
});
