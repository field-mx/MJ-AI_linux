import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve } from "node:path";
import {validateBuildDirectory} from './build-path.mjs';

const root = resolve(import.meta.dirname, "..");
const src = join(root, "src");
const dist = validateBuildDirectory(root,process.env.BUILD_DIR ? resolve(process.env.BUILD_DIR) : join(root, "dist"));

if (!existsSync(src)) {
  throw new Error("src directory does not exist.");
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
// Keep copying portable: fs.cpSync fails on this Windows execution environment.
function copySource(from,to){
  mkdirSync(to,{recursive:true});
  for(const entry of readdirSync(from,{withFileTypes:true})){
    const source=join(from,entry.name),target=join(to,entry.name);
    if(entry.isDirectory())copySource(source,target);
    else if(entry.isFile())copyFileSync(source,target);
    else throw new Error('Build source must contain ordinary files and directories: '+source);
  }
}
copySource(src,dist);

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
for (const token of ["styles.css", "app.js"]) {
  if (!html.includes(token)) throw new Error(`index.html does not reference ${token}`);
}

const js = readFileSync(join(dist, "app.js"), "utf8");
if (!js.includes("assets/task-example.png")) {
  throw new Error("app.js does not reference the task example asset");
}
function checkModules(dir) {
  for (const entry of readdirSync(dir, {withFileTypes:true})) {
    const path=join(dir,entry.name);
    if(entry.isDirectory())checkModules(path);
    else if(entry.name.endsWith('.js'))execFileSync(process.execPath,['--check',path],{stdio:'pipe'});
  }
}
checkModules(dist);

console.log(`Build complete: ${dist}`);
