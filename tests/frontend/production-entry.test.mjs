import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepareFrontendEntry} from '../../scripts/frontend-entry.mjs';
import {stampFrontendHtml, stampFrontendModule} from '../../scripts/frontend-manifest.mjs';

const src = path => readFileSync(new URL('../../src/' + path, import.meta.url), 'utf8');
function fixture(t) {
  const dir = mkdtempSync(join(tmpdir(), 'mijie-entry-'));
  t.after(() => rmSync(dir, {recursive:true, force:true}));
  mkdirSync(join(dir, 'styles'));
  return dir;
}

test('production entry preserves cascade and loads two CSS files and two matching module hints', t => {
  const dir = fixture(t), html = src('index.html');
  const sheets = Array.from(html.matchAll(/href="(?:\.\/)?(styles\/[\w-]+\.css)\?/g), ([, path]) => path);
  for (const path of sheets) writeFileSync(join(dir, path), src(path));
  const buildId = '1.0.0-abc';
  const result = stampFrontendHtml(prepareFrontendEntry(html, dir), {buildId});
  const css = Array.from(result.matchAll(/rel="stylesheet" href="([^"]+)"/g), ([, href]) => href);
  assert.equal(css.length, 2);
  assert.equal(css[0], './styles.css?v=' + buildId);
  assert.match(css[1], /^\.\/styles\/entry-[a-f0-9]{16}\.css\?v=1\.0\.0-abc$/);
  assert.equal(readFileSync(join(dir, css[1].split('?')[0]), 'utf8'),
    sheets.map(path => src(path).replace(/^\uFEFF/, '')).join('\n'));
  for (const path of sheets) assert.equal(readFileSync(join(dir, path), 'utf8'), src(path));
  const hints = Array.from(result.split('</head>')[0].matchAll(/rel="modulepreload" href="([^"]+)"/g), ([, href]) => href);
  assert.deepEqual(hints, ['./app.js?v=' + buildId, './modules/redesign.js?v=' + buildId]);
  assert.ok(result.includes('type="module" src="' + hints[0] + '"'));
  assert.ok(stampFrontendModule(src('app.js'), buildId).includes("'" + hints[1] + "'"));
  const tool = src('tools/easywrite/index.html');
  assert.equal(prepareFrontendEntry(tool, dir), tool);
});

test('conditional links and directives stay separate, adjacent URLs stay relative and content changes the bundle URL', t => {
  const dir = fixture(t);
  const sheet = name => '<link rel="stylesheet" href="styles/' + name + '.css?v=one">';
  const special = '<link rel="stylesheet" href="styles/p.css?v=one" media="print">';
  const html = '<head>' + sheet('a') + sheet('b') + special + sheet('c') +
    '</head><script type="module" src="./app.js?v=one"></script>';
  const write = css => writeFileSync(join(dir, 'styles/a.css'), css);
  writeFileSync(join(dir, 'styles/b.css'), 'b{background:url(../img/t.png)}');
  for (const css of ['@import "x.css";', '@charset "UTF-8";', '@namespace svg url(x);']) {
    write(css);
    assert.ok(prepareFrontendEntry(html, dir).includes(sheet('a') + sheet('b') + special + sheet('c')));
  }
  write('a{}');
  const first = prepareFrontendEntry(html, dir);
  assert.ok(first.includes(special + sheet('c')));
  const bundle = first.match(/href="\.\/(styles\/entry-[\da-f]+\.css)/)[1];
  assert.equal(readFileSync(join(dir, bundle), 'utf8'), 'a{}\nb{background:url(../img/t.png)}');
  write('a{color:green}');
  assert.ok(!prepareFrontendEntry(html, dir).includes(bundle));
});
