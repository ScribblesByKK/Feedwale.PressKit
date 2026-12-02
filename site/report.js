(() => {
  const cfg = window.REPORT_CONFIG || { api: '/api' };
  const MB = 1024 * 1024, MAX_TOTAL = 15 * MB, MAX_FILES = 4;
  const OK = { 'image/png': ['png'], 'image/jpeg': ['jpg', 'jpeg'], 'image/webp': ['webp'], 'image/gif': ['gif'], 'video/mp4': ['mp4'], 'video/webm': ['webm'], 'video/quicktime': ['mov'] };
  const $ = (id) => document.getElementById(id);
  const form = $('report'), list = $('filelist'), send = $('send'), progress = $('progress'), formerr = $('formerr');
  let files = [], token = '', widget = null;

  const size = (n) => (n >= MB ? (n / MB).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
  const setErr = (field, msg) => { const el = form.querySelector(`.err[data-for="${field}"]`); if (el) el.textContent = msg || ''; };
  const clearErrs = () => { form.querySelectorAll('.err').forEach((e) => (e.textContent = '')); formerr.textContent = ''; };

  // ----- Turnstile -----
  const s = document.createElement('script');
  s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'; s.async = true;
  s.onload = () => { widget = window.turnstile.render('#ts', { sitekey: cfg.turnstileSiteKey, callback: (t) => { token = t; }, 'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; } }); };
  document.head.appendChild(s);
  const resetBot = () => { token = ''; try { if (widget !== null) window.turnstile.reset(widget); } catch {} };

  // ----- attachments -----
  const renderFiles = () => {
    list.textContent = '';
    files.forEach((f, i) => {
      const li = document.createElement('li');
      const span = document.createElement('span'); span.textContent = `${f.name} · ${size(f.size)}`;
      const b = document.createElement('button'); b.type = 'button'; b.textContent = '✕'; b.setAttribute('aria-label', `Remove ${f.name}`);
      b.addEventListener('click', () => { files.splice(i, 1); renderFiles(); setErr('files', ''); });
      li.append(span, b); list.appendChild(li);
    });
  };
  $('files').addEventListener('change', (e) => {
    setErr('files', '');
    for (const f of e.target.files) {
      const ext = f.name.split('.').pop().toLowerCase();
      if (!OK[f.type] || !OK[f.type].includes(ext)) { setErr('files', `"${f.name}" isn't a supported image or video.`); continue; }
      if (files.length >= MAX_FILES) { setErr('files', `You can attach up to ${MAX_FILES} files.`); break; }
      if (files.reduce((n, x) => n + x.size, 0) + f.size > MAX_TOTAL) { setErr('files', 'Attachments must total 15 MB or less.'); break; }
      if (f.size < 1) { setErr('files', `"${f.name}" is empty.`); continue; }
      files.push(f);
    }
    e.target.value = ''; renderFiles();
  });

  // ----- small UI bits -----
  $('description').addEventListener('input', (e) => { $('dcount').textContent = e.target.value.length; });
  $('private').addEventListener('change', (e) => { $('emailreq').hidden = !e.target.checked; $('email').required = e.target.checked; });

  // ----- submit -----
  const upload = (url, file, onProgress) => new Promise((resolve) => {
    const x = new XMLHttpRequest(); x.open('PUT', url); x.setRequestHeader('content-type', file.type);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(Math.round((e.loaded / e.total) * 100));
    x.onload = () => resolve(x.status === 200); x.onerror = () => resolve(false); x.send(file);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault(); clearErrs();
    const v = (id) => $(id).value.trim();
    let bad = false;
    if (v('title').length < 5) { setErr('title', 'Add a short title (at least 5 characters).'); bad = true; }
    if (v('description').length < 10) { setErr('description', 'Describe what happened (at least 10 characters).'); bad = true; }
    if (v('email') && !$('email').checkValidity()) { setErr('email', 'That email address does not look right.'); bad = true; }
    if ($('private').checked && !v('email')) { setErr('email', 'Add an email so we can reply to a private report.'); bad = true; }
    if (bad) { form.querySelector('.err:not(:empty)')?.previousElementSibling?.focus?.(); return; }
    if (!token) { formerr.textContent = 'Please wait for the verification to finish, then send again.'; return; }

    send.disabled = true; progress.textContent = 'Sending…';
    let res, data;
    try {
      res = await fetch(cfg.api + '/report', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        kind: v('kind'), title: v('title'), description: $('description').value, appVersion: v('appVersion'), windows: v('windows'), name: v('name'), email: v('email'),
        private: $('private').checked, website: $('website').value, turnstile: token, files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })) }) });
      data = await res.json();
    } catch { formerr.textContent = 'Could not reach the report service. Check your connection and try again.'; send.disabled = false; progress.textContent = ''; resetBot(); return; }
    if (!data.ok) {
      (data.field && form.querySelector(`.err[data-for="${data.field}"]`)) ? setErr(data.field, data.message) : (formerr.textContent = data.message || 'Something went wrong.');
      send.disabled = false; progress.textContent = ''; resetBot(); return;
    }

    let failed = 0;
    for (const u of data.uploads || []) {
      const f = files[u.index];
      progress.textContent = `Uploading ${u.index + 1} of ${data.uploads.length}: ${f.name} (0%)`;
      const okUp = await upload(`${cfg.api}/upload/${u.token}`, f, (p) => { progress.textContent = `Uploading ${u.index + 1} of ${data.uploads.length}: ${f.name} (${p}%)`; });
      if (!okUp) failed++;
    }
    finish(data, failed);
  });

  function finish(data, failed) {
    const done = $('done'); done.textContent = '';
    const h = document.createElement('h2'); h.textContent = 'Thank you, your report was sent.'; done.appendChild(h);
    const p = document.createElement('p');
    if (data.private) p.textContent = `It went to our private tracker.${$('email').value.trim() ? ` We'll reply to ${$('email').value.trim()} if we need more details.` : ''}`;
    else { p.append('It is now public issue '); const a = document.createElement('a'); a.href = data.issue.url; a.textContent = `#${data.issue.number}`; a.rel = 'noopener'; p.append(a, ' on GitHub, where you can follow progress.'); }
    done.appendChild(p);
    if (failed) { const w = document.createElement('p'); w.className = 'err'; w.textContent = `${failed} attachment${failed > 1 ? 's' : ''} could not be uploaded. The report itself was filed; reply there or send it again with the file.`; done.appendChild(w); }
    form.hidden = true; done.hidden = false; done.focus(); scrollTo({ top: 0 });
  }
})();
