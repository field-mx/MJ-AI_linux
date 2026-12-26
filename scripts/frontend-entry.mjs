import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

// Keep token boundaries (notably descendant selectors, media conditions and
// math operators). Copy escaped characters and the contents of strings/URLs
// verbatim, including comment-looking text and data URI punctuation.
export function minifyCss(source) {
  const out = [];
  let space = false, i = 0;
  function quoted(quote) {
    while (i < source.length) {
      const char = source[i++];
      if (char === '\\') i++;
      else if (char === quote) break;
    }
  }
  while (i < source.length) {
    const start = i, char = source[i++];
    if (char === '/' && source[i] === '*') {
      const end = source.indexOf('*/', i + 1);
      if (end < 0) throw Error('Unclosed CSS comment');
      i = end + 2;
      continue;
    }
    if (/[ \t\n\r\f]/.test(char)) {
      space = true;
      continue;
    }
    const prev = out.at(-1);
    if (space && prev && !'{},;>~(:'.includes(prev) && !'{},;>~)'.includes(char)) out.push(' ');
    space = false;
    if (char === '}' && prev === ';') out.pop();
    if (char === '\\') i++;
    else if (char === '"' || char === "'") quoted(char);
    else if ((char === 'u' || char === 'U') && source.slice(i, i + 3).toLowerCase() === 'rl(') {
      i += 3;
      while (i < source.length) {
        const part = source[i++];
        if (part === '\\') i++;
        else if (part === '"' || part === "'") quoted(part);
        else if (part === ')') break;
      }
    }
    out.push(source.slice(start, i));
  }
  return out.join('');
}

// Expand only literal, project-owned route sheets. A typo must break the
// release, rather than leaving a secondary page without its stylesheet.
export function stampRouteStyles(code, dist, buildId) {
  return code.replace(/(['"])\.\/styles\/([\w-]+\.css)(?:\?v=[\w.-]+)?\1/g, (_, quote, file) => {
    if (!readFileSync(join(dist, 'styles', file), 'utf8').trim()) throw Error('Empty route CSS: ' + file);
    return quote + './styles/' + file + '?v=' + buildId + quote;
  });
}

// Match only the plain, versioned links used in our static entry template.
// Extra attributes, nested paths and non-whitespace markup break a run.
const sheet = /<link\s+rel="stylesheet"\s+href="(?:\.\/)?(styles\.css|styles\/[\w-]+\.css)\?v=[\w.-]+"\s*\/?>/g;
const run = new RegExp(sheet.source + '(?:\\s*' + sheet.source + ')+', 'g');

export function prepareFrontendEntry(html, dist) {
  const entry = html.match(/<script type="module" src="(\.\/app\.js\?v=[\w.-]+)"/);
  if (!entry) return html;
  return html.replace(/<head>[\s\S]*?<\/head>/, head => {
    const bundled = head.replace(run, links => {
      const sheets = Array.from(links.matchAll(sheet), ([, file]) =>
        readFileSync(join(dist, file), 'utf8').replace(/^\uFEFF/, ''));
      // Keep file-level directives in their own sheets. Plain url() references
      // keep their base because the output sits beside the original styles.
      if (sheets.some(css => /@(?:charset|import|namespace)\b/i.test(css))) return links;
      // styles.css lives one directory up. Never relocate its relative URLs.
      if (links.includes('styles.css?') && /url\s*\(/i.test(sheets[0])) return links;
      const css = sheets.map(minifyCss).join('');
      const digest = createHash('sha256').update(css).digest('hex').slice(0, 16);
      const name = 'entry-' + digest + '.css';
      writeFileSync(join(dist, 'styles', name), css);
      return '<link rel="stylesheet" href="./styles/' + name + '?v=build" />';
    });
    if (bundled.includes('rel="modulepreload"')) return bundled;
    // Only warm the entry and its eager first import. stampFrontendHtml
    // and stampFrontendModule apply the same build ID to all three URLs.
    return bundled.replace('</head>', [
      '  <link rel="modulepreload" href="' + entry[1] + '" />',
      '  <link rel="modulepreload" href="./modules/redesign.js?v=build" />',
      '</head>'
    ].join('\n'));
  });
}
