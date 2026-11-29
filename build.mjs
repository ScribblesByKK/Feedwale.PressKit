// Builds dist/: copies site/ and renders privacy-policy.md (the single source) into /privacy/.
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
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
