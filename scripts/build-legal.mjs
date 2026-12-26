#!/usr/bin/env node
/*
 * Renders the newest version of each document in legal/ into an HTML partial
 * that src/pages/privacy.njk and src/pages/terms.njk include.
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/partials/legal');
const LANGUAGES = ['de', 'en'];
const FILE = /^(\d{4}-\d{2}-\d{2})\.(de|en)\.md$/;

const EFFECTIVE = {
  de: (date) => `Gültig ab ${date.toLocaleDateString('de-DE', { dateStyle: 'long', timeZone: 'UTC' })}`,
  en: (date) => `In effect from ${date.toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' })}`,
};

/** Heading text as a URL fragment, unique per language. */
function slug(text, language) {
  const base = text
    .toLowerCase()
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  return `${language}-${base}`;
}

function render(markdown, language, version) {
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }) {
        const id = depth === 1 ? language : slug(text, language);
        const heading = `<h${depth} id="${id}" class="scroll-mt-20">${this.parser.parseInline(tokens)}</h${depth}>\n`;
        if (depth !== 1) return heading;
        return `${heading}<p class="text-sm text-slate-500 dark:text-slate-400">${EFFECTIVE[language](new Date(version))}</p>\n`;
      },
    },
  });
  return marked
    .parse(markdown)
    .replace(/<table>/g, '<div class="overflow-x-auto"><table>')
    .replace(/<\/table>/g, '</table></div>');
}

mkdirSync(OUT, { recursive: true });

for (const document of ['privacy', 'terms']) {
  const folder = join(ROOT, 'legal', document);
  const files = readdirSync(folder);
  const misnamed = files.filter((name) => !FILE.test(name));
  if (misnamed.length) throw new Error(`legal/${document}: unexpected file ${misnamed.join(', ')}`);

  const version = files.map((name) => name.slice(0, 10)).sort().at(-1);
  for (const language of LANGUAGES) {
    const source = readFileSync(join(folder, `${version}.${language}.md`), 'utf8');
    writeFileSync(join(OUT, `${document}.${language}.html`), render(source, language, version));
  }
  console.log(`legal: ${document} ${version}`);
}
