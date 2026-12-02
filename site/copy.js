(() => {
  const btn = document.querySelector('.copy');
  const code = document.getElementById('winget-cmd');
  if (!btn || !code) return;
  const defaultLabel = btn.dataset.label || 'Copy winget command', copiedLabel = btn.dataset.copied || 'Copied';
  const text = code.textContent.replace(/^\s*>\s*/, '').trim();
  const flash = (msg) => {
    btn.classList.add('done'); btn.setAttribute('aria-label', msg); btn.title = msg;
    setTimeout(() => { btn.classList.remove('done'); btn.setAttribute('aria-label', defaultLabel); btn.title = defaultLabel; }, 1800);
  };
  // navigator.clipboard only exists in secure contexts (https/localhost); execCommand also works on plain http.
  const legacyCopy = () => {
    const ta = document.createElement('textarea');
    ta.value = text; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;font-size:16px';
    document.body.appendChild(ta);
    ta.select(); ta.setSelectionRange(0, text.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch {}
    ta.remove();
    return ok;
  };
  btn.addEventListener('click', async () => {
    let ok = false;
    if (navigator.clipboard && window.isSecureContext) {
      try { await navigator.clipboard.writeText(text); ok = true; } catch {}
    }
    if (!ok) ok = legacyCopy();
    if (ok) flash(copiedLabel);
    else { getSelection().selectAllChildren(code); btn.title = 'Ctrl+C'; }
  });
})();
