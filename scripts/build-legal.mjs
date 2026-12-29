#!/usr/bin/env node
/*
 * Lays out each document in legal/ as an HTML partial that
 * src/pages/privacy.njk and src/pages/terms.njk include: the version in effect
 * today, and below it the next one, if there is one. Until the first dated
 * version takes effect, src/partials/legal-previous/ holds the text in effect.
 */

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Marked } from 'marked';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src/partials/legal');
const LANGUAGES = ['de', 'en'];
const FILE = /^(\d{4}-\d{2}-\d{2})\.(de|en)\.md$/;

const DATE = {
  de: (date) => date.toLocaleDateString('de-DE', { dateStyle: 'long', timeZone: 'UTC' }),
  en: (date) => date.toLocaleDateString('en-GB', { dateStyle: 'long', timeZone: 'UTC' }),
};
const EFFECTIVE = {
  de: (date) => `Gültig ab ${DATE.de(date)}`,
  en: (date) => `In effect from ${DATE.en(date)}`,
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

function render(markdown, language, version, anchor) {
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth, text }) {
        const id = anchor + (depth === 1 ? language : slug(text, language));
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

/** One version in both languages. `anchor` is empty for the text in effect. */
function article(document, version, anchor = '') {
  const [de, en] = LANGUAGES.map((language) => {
    const source = readFileSync(join(ROOT, 'legal', document, `${version}.${language}.md`), 'utf8');
    return `<article lang="${language}">\n${render(source, language, version, anchor)}</article>`;
  });
  return `${de}\n<hr class="my-12 border-slate-300 dark:border-navy-700" />\n${en}\n`;
}

function links(document, anchor = '') {
  return `<p class="text-sm">
  <a href="#${anchor}de" lang="de">Deutsch</a> &middot; <a href="#${anchor}en" lang="en">English</a> &middot;
  <a href="https://github.com/fjaeckel/ninerlog-website/tree/main/legal/${document}">Alle Fassungen / All versions</a>
</p>
`;
}

mkdirSync(OUT, { recursive: true });

// Versions change at midnight UTC, as in the API. LEGAL_TODAY previews another day.
const today = process.env.LEGAL_TODAY ?? new Date().toISOString().slice(0, 10);

for (const document of ['privacy', 'terms']) {
  const files = readdirSync(join(ROOT, 'legal', document));
  const misnamed = files.filter((name) => !FILE.test(name));
  if (misnamed.length) throw new Error(`legal/${document}: unexpected file ${misnamed.join(', ')}`);

  const versions = [...new Set(files.map((name) => name.slice(0, 10)))].sort();
  const current = versions.filter((version) => version <= today).at(-1);
  const upcoming = versions.find((version) => version > today);

  let page = '';
  if (upcoming) {
    const date = new Date(upcoming);
    page += `<p class="not-prose mb-10 rounded-lg border border-sky-300 dark:border-sky-700 bg-sky-50 dark:bg-sky-950 px-4 py-3 text-sm">
  <span lang="de">Ab ${DATE.de(date)} gilt eine <a class="underline" href="#next-de">neue Fassung</a>.</span>
  <span lang="en">A <a class="underline" href="#next-en">new version</a> takes effect on ${DATE.en(date)}.</span>
</p>
`;
  }
  page += current
    ? links(document) + article(document, current)
    : `<article>\n${readFileSync(join(ROOT, 'src/partials/legal-previous', `${document}.html`), 'utf8')}</article>\n`;
  if (upcoming) {
    page += `<hr class="my-16 border-4 border-slate-300 dark:border-navy-700" />\n${links(document, 'next-')}${article(document, upcoming, 'next-')}`;
  }
  writeFileSync(join(OUT, `${document}.html`), page);
  console.log(`legal: ${document} ${current ?? 'previous text'}${upcoming ? `, upcoming ${upcoming}` : ''}`);
}
