import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { stampFrontendModule } from '../../scripts/frontend-manifest.mjs';

test('v0.57 restores original forest-green palette (zero #1d9bf0) while preserving touch-action and mobile shadow reduction', () => {
  const themeCss = readFileSync(new URL('../../src/styles/theme-modes.css', import.meta.url), 'utf8');
  assert.match(themeCss, /--site-accent:\s*#1f513b;/);
  assert.match(themeCss, /--site-accent-hover:\s*#173e2d;/);
  assert.match(themeCss, /--site-highlight:\s*#1f513b;/);
  assert.match(themeCss, /:root\[data-theme="dark"\][\s\S]*--site-accent:\s*#2c7a57;[\s\S]*--site-highlight:\s*#4ade9b;/);
  assert.match(themeCss, /touch-action:\s*manipulation;/);

  const portalSurfacesCss = readFileSync(new URL('../../src/styles/portal-surfaces.css', import.meta.url), 'utf8');
  assert.match(portalSurfacesCss, /background:\s*#f9faf8;/);
  assert.match(portalSurfacesCss, /\.rd-skeleton/);
  assert.match(portalSurfacesCss, /box-shadow:none/);

  const stylesDir = new URL('../../src/styles/', import.meta.url);
  const cssFiles = [
    new URL('../../src/styles.css', import.meta.url),
    ...readdirSync(stylesDir).filter(f => f.endsWith('.css')).map(f => new URL(f, stylesDir))
  ];
  for (const file of cssFiles) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /#1d9bf0/i, `Unexpected #1d9bf0 in ${file.pathname}`);
  }
});

test('v0.57 preserves dynamic import() for secondary routes, 0ms active tab feedback, and stampFrontendModule dynamic stamps', () => {
  const redesignJs = readFileSync(new URL('../../src/modules/redesign.js', import.meta.url), 'utf8');
  assert.match(redesignJs, /import\('\.\.\/pages\/admin-console\.js'\)/);
  assert.match(redesignJs, /import\('\.\.\/pages\/trades\.js'\)/);
  assert.match(redesignJs, /import\('\.\.\/pages\/work-editor\.js'\)/);
  assert.match(redesignJs, /import\('\.\.\/pages\/rankings\.js'\)/);
  assert.match(redesignJs, /import\('\.\/ranking-charts\.js'\)/);
  assert.match(redesignJs, /document\.querySelectorAll\('#global-nav \[data-view\]'\)\.forEach/);
  assert.match(redesignJs, /rd-skeleton/);

  const stamped = stampFrontendModule("const load = () => import('../pages/admin-console.js');", '0.57.0-abc');
  assert.equal(stamped, "const load = () => import('../pages/admin-console.js?v=0.57.0-abc');");

  const dockJs = readFileSync(new URL('../../src/modules/global-dock.js', import.meta.url), 'utf8');
  assert.match(dockJs, /requestIdleCallback/);
  assert.match(dockJs, /#28543d/);
});
