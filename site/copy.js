(() => {
  const btn = document.querySelector('.copy');
  const code = document.getElementById('winget-cmd');
  if (!btn || !code) return;
  const text = code.textContent.replace(/^\s*>\s*/, '').trim();
  btn.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
    catch { btn.textContent = 'Press Ctrl+C'; getSelection().selectAllChildren(code); }
    setTimeout(() => { btn.textContent = 'Copy'; }, 1800);
  });
})();
