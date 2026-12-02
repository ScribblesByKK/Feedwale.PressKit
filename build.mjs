// Builds dist/: copies site/ and renders privacy-policy.md (the single source) into /privacy/.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { marked } from 'marked';

await rm('dist', { recursive: true, force: true });
await cp('site', 'dist', { recursive: true });

const md = (await readFile('privacy-policy.md', 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
const body = marked.parse(md);
const tpl = await readFile('site/privacy.template.html', 'utf8');
await mkdir('dist/privacy', { recursive: true });
await writeFile('dist/privacy/index.html', tpl.replace('<!--CONTENT-->', body));
await rm('dist/privacy.template.html');
await writeFile('dist/_redirects', '/privacy-policy /privacy 301\n');

// Home page in every language: site/index.template.html + locales/<slug>.json (English is the root, the rest /<slug>/).
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const locales = [];
for (const f of (await readdir('locales')).filter((f) => f.endsWith('.json'))) locales.push(JSON.parse(await readFile(`locales/${f}`, 'utf8')));
locales.sort((a, b) => (a.slug === 'en' ? -1 : b.slug === 'en' ? 1 : a.slug.localeCompare(b.slug)));
const slugs = locales.filter((l) => l.slug !== 'en').map((l) => l.slug);
const names = ['1-overview', '2-reader-view', '3-on-device-summaries', '4-sync', '5-themes-dark', '6-keyboard', '7-adaptive'];
const redirect = `<script>(function(){try{var S=${JSON.stringify(slugs)},t=localStorage.getItem('fw-lang');if(!t){var L=navigator.languages&&navigator.languages.length?navigator.languages:[navigator.language||''];for(var i=0;i<L.length&&!t;i++){var l=String(L[i]).toLowerCase(),b=l.split('-')[0];if(b==='en')t='en';else if(S.indexOf(l)>-1)t=l;else if(b==='pt')t='pt-br';else if(b==='zh'&&/^zh(-cn|-sg|-hans.*)?$/.test(l))t='zh-hans';else if(S.indexOf(b)>-1)t=b}}if(t&&t!=='en'&&S.indexOf(t)>-1)location.replace('/'+t+'/'+location.hash)}catch(e){}})()</script>`;
const page = await readFile('site/index.template.html', 'utf8');
for (const loc of locales) {
  const en = loc.slug === 'en';
  const n = loc.slides.length;
  const slides = loc.slides.map((s, i) => {
    const src = en ? `/img/${names[i]}.png` : `/img/${loc.slug}/${names[i]}.webp`;
    return `    <li class="slide" role="group" aria-roledescription="slide" aria-label="${i + 1} / ${n}"><img ${i ? 'loading="lazy" ' : ''}data-eyebrow="${esc(s.eyebrow)}" data-title="${esc(s.title)}" src="${src}" alt="${esc(s.alt)}" width="1920" height="1080"></li>`;
  }).join('\n');
  const dots = loc.slides.map((_, i) => `<button type="button" aria-label="${esc(loc.ui.goTo.replace('{n}', i + 1))}"></button>`).join('');
  const cards = loc.cards.map((c) => `  <div class="card"><h3>${esc(c.t)}</h3><p>${en ? c.p : esc(c.p)}</p></div>`).join('\n');
  const langs = locales.map((l) => `<a href="${l.slug === 'en' ? '/' : `/${l.slug}/`}" lang="${l.tag.split('-')[0] === 'pt' || l.slug === 'zh-hans' ? l.tag : l.slug}" hreflang="${l.slug}" data-lang="${l.slug}"${l.slug === loc.slug ? ' aria-current="page"' : ''}>${esc(l.ui.name)}</a>`).join('');
  const vals = { lang: loc.tag.split('-')[0] === 'pt' ? loc.tag : loc.slug === 'zh-hans' ? 'zh-Hans' : loc.slug, dir: loc.dir, tag: loc.tag, title: esc(loc.title), description: esc(loc.description), 'hero.h1': esc(loc.hero.h1), 'hero.p': esc(loc.hero.p) };
  for (const [k, v] of Object.entries(loc.ui)) vals[`ui.${k}`] = esc(v);
  let html = page.replace(/\{\{([\w.]+)\}\}/g, (m, k) => (k in vals ? vals[k] : m));
  html = html.replace('{{redirect}}', en ? redirect : '').replace('{{slides}}', () => slides).replace('{{dots}}', () => dots).replace('{{cards}}', () => cards).replace('{{langs}}', () => langs);
  if (en) await writeFile('dist/index.html', html);
  else { await mkdir(`dist/${loc.slug}`, { recursive: true }); await writeFile(`dist/${loc.slug}/index.html`, html); }
}
await rm('dist/index.template.html');
console.log(`built ${locales.length} home pages`);
