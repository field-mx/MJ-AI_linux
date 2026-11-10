import {existsSync,realpathSync} from 'node:fs';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';

// Check both lexical and real paths before a build can remove its output.
export function validateBuildDirectory(root,output){
 const project=resolve(root),target=resolve(output);
 const allowed=(base,path)=>{const rel=relative(base,path);return rel!==''&&!isAbsolute(rel)&&rel.split(sep)[0].startsWith('dist');};
 if(!allowed(project,target))throw Error('Build output must be a dist directory inside the project');
 let ancestor=target;
 while(!existsSync(ancestor)){
  const parent=dirname(ancestor);if(parent===ancestor)throw Error('Build output has no existing ancestor');
  ancestor=parent;
 }
 const actualTarget=join(realpathSync(ancestor),relative(ancestor,target));
 if(!allowed(realpathSync(project),actualTarget))throw Error('Build output resolves outside the project dist directories');
 return target;
}
