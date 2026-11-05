import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join, resolve, relative, isAbsolute } from "node:path";

const root = resolve(import.meta.dirname, "..");
const src = join(root, "src");
const dist = process.env.BUILD_DIR ? resolve(process.env.BUILD_DIR) : join(root, "dist");
const outputRelative=relative(root,dist);
if (dist === src || !/^dist(?:-[\w-]+)?$/.test(outputRelative) || isAbsolute(outputRelative)) throw new Error('Build output must be a dist directory inside the project');

if (!existsSync(src)) {
  throw new Error("src directory does not exist.");
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });
function copyDirectory(source,target){
  mkdirSync(target,{recursive:true});
  for(const entry of readdirSync(source,{withFileTypes:true})){
    const from=join(source,entry.name),to=join(target,entry.name);
    if(entry.isDirectory())copyDirectory(from,to);
    else if(entry.isFile())copyFileSync(from,to);
    else throw new Error('Build source must contain regular files and directories');
  }
}
copyDirectory(src,dist);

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
