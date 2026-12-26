import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import {createFrontendManifest,stampFrontendHtml,stampFrontendModule} from './frontend-manifest.mjs';
import {minifyCss,prepareFrontendEntry,stampRouteStyles} from './frontend-entry.mjs';
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import schoolCatalog from '../src/modules/school-catalog.js';
import {verifySchoolEmblems} from './verify-school-emblems.mjs';

const root = resolve(import.meta.dirname, "..");
const src = join(root, "src");
const dist = process.env.BUILD_DIR ? resolve(process.env.BUILD_DIR) : join(root, "dist");
if (dist === src || dist === root || !dist.startsWith(join(root, 'dist'))) throw new Error('Build output must be a dist directory inside the project');

if (!existsSync(src)) {
  throw new Error("src directory does not exist.");
}

const schools = JSON.parse(readFileSync(join(root, 'config/schools.json'), 'utf8'));
if (JSON.stringify(schools) !== JSON.stringify(schoolCatalog)) {
  throw new Error('Update src/modules/school-catalog.js to match config/schools.json');
}

verifySchoolEmblems(schools);

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
cpSync(src, dist, { recursive: true });
for (const file of ['styles.css', ...readdirSync(join(dist,'styles')).filter(name=>name.endsWith('.css')).map(name=>join('styles',name))]) {
  const path = join(dist, file);
  writeFileSync(path, minifyCss(readFileSync(path, 'utf8')));
}
const version=JSON.parse(readFileSync(join(root,'package.json'),'utf8')).version;
const entry = join(dist, 'index.html');
const prepared = prepareFrontendEntry(readFileSync(entry, 'utf8'), dist);
// Fingerprint the actual delivery layout, including the CSS bundle and preload list.
writeFileSync(entry, prepared);
const frontendManifest=createFrontendManifest(dist,version);
for (const file of [entry, join(dist, 'tools', 'easywrite', 'index.html')]) {
  writeFileSync(file, stampFrontendHtml(readFileSync(file, 'utf8'), frontendManifest));
}
writeFileSync(join(dist,'build-manifest.json'),JSON.stringify(frontendManifest,null,2)+'\n');

const required = [
  "index.html",
  "styles.css",
  "app.js",
  "assets/task-example.png"
];

for (const file of required) {
  const target = join(dist, file);
  if (!existsSync(target) || statSync(target).size === 0) {
    throw new Error(`Build missing required file: ${file}`);
  }
}

const html = readFileSync(join(dist, "index.html"), "utf8");
if ((html.match(/rel="stylesheet"/g)||[]).length !== 1 || !html.includes("./styles/entry-")) throw Error("Expected one core CSS bundle");
if (!html.includes('app.js')) throw Error('index.html does not reference app.js');

const js = readFileSync(join(dist, "app.js"), "utf8");
if (!js.includes("assets/task-example.png")) {
  throw new Error("app.js does not reference the task example asset");
}
function checkModules(dir) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    const path=join(dir,entry.name);
    if(entry.isDirectory())checkModules(path);
    else if(entry.name.endsWith('.js')){
      let code = stampFrontendModule(readFileSync(path,'utf8'),frontendManifest.buildId);
      if (path === join(dist,'modules','redesign.js')) code = stampRouteStyles(code, dist, frontendManifest.buildId);
      writeFileSync(path, code);
      execFileSync(process.execPath,['--check',path],{stdio:'pipe'});
    }
  }
}
checkModules(dist);

console.log(`Build complete: ${dist}`);
