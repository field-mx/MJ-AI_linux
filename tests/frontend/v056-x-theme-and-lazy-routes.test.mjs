import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { stampFrontendModule } from '../../scripts/frontend-manifest.mjs';

test('v0.56 theme-modes.css uses X pure black/white/blue palette and clears old forest green across styles', () => {
  const themeCss = readFileSync(new URL('../../src/styles/theme-modes.css', import.meta.url), 'utf8');
  assert.match(themeCss, /--site-accent:\s*#1d9bf0;/);
  assert.match(themeCss, /--site-accent-hover:\s*#1a8cd8;/);
  assert.match(themeCss, /--site-text:\s*#0f1419;/);
  assert.match(themeCss, /:root\[data-theme="dark"\][\s\S]*--site-bg:\s*#000000;[\s\S]*--site-text:\s*#e7e9ea;[\s\S]*--site-accent:\s*#1d9bf0;/);
  assert.match(themeCss, /--follow-bg:\s*#0f1419;/);
  assert.match(themeCss, /touch-action:\s*manipulation;/);

  const stylesDir = new URL('../../src/styles/', import.meta.url);
  const cssFiles = [
    new URL('../../src/styles.css', import.meta.url),
    ...readdirSync(stylesDir).filter(f => f.endsWith('.css')).map(f => new URL(f, stylesDir))
  ];
  const oldGreenRe = /#(?:1f513b|173e2d|2c7a57|4ade9b|40534b|25382c|252925|28543d)\b/i;
  for (const file of cssFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, oldGreenRe, `Unexpected old forest green in ${file.pathname}`);
  }
});

test('v0.56 redesign.js uses dynamic import() for secondary routes, 0ms active tab feedback, and stampFrontendModule stamps dynamic imports', () => {
  const redesignJs = readFileSync(new URL('../../src/modules/redesign.js', import.meta.url), 'utf8');
  assert.match(redesignJs, /import\('\.\.\/pages\/admin-console\.js'\)/);
  assert.match(redesignJs, /import\('\.\.\/pages\/trades\.js'\)/);
  assert.match(redesignJs, /import\('\.\.\/pages\/work-editor\.js'\)/);
  assert.match(redesignJs, /import\('\.\.\/pages\/rankings\.js'\)/);
  assert.match(redesignJs, /import\('\.\/ranking-charts\.js'\)/);
  assert.match(redesignJs, /document\.querySelectorAll\('#global-nav \[data-view\]'\)\.forEach/);
  assert.match(redesignJs, /rd-skeleton/);

  const stamped = stampFrontendModule("const load = () => import('../pages/admin-console.js');", '0.56.0-abc');
  assert.equal(stamped, "const load = () => import('../pages/admin-console.js?v=0.56.0-abc');");

  const dockJs = readFileSync(new URL('../../src/modules/global-dock.js', import.meta.url), 'utf8');
  assert.match(dockJs, /requestIdleCallback/);
});
