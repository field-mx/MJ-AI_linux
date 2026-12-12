import {createHash} from 'node:crypto';
import {readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';

// Match only the plain, versioned links used in our static entry template.
// Extra attributes, nested paths and non-whitespace markup break a run.
const sheet = /<link\s+rel="stylesheet"\s+href="(?:\.\/)?styles\/([\w-]+\.css)\?v=[\w.-]+"\s*\/?>/g;
const run = new RegExp(sheet.source + '(?:\\s*' + sheet.source + ')+', 'g');

export function prepareFrontendEntry(html, dist) {
  const entry = html.match(/<script type="module" src="(\.\/app\.js\?v=[\w.-]+)"/);
  if (!entry) return html;
  return html.replace(/<head>[\s\S]*?<\/head>/, head => {
    const bundled = head.replace(run, links => {
      const sheets = Array.from(links.matchAll(sheet), ([, file]) =>
        readFileSync(join(dist, 'styles', file), 'utf8').replace(/^\uFEFF/, ''));
      // Keep file-level directives in their own sheets. Plain url() references
      // keep their base because the output sits beside the original styles.
      if (sheets.some(css => /@(?:charset|import|namespace)\b/i.test(css))) return links;
      const css = sheets.join('\n');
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
