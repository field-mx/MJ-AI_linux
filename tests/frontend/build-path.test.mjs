import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {validateBuildDirectory} from '../../scripts/build-path.mjs';

test('build allows project dist outputs and rejects root, source, sibling and traversal targets',t=>{
 const fixture=mkdtempSync(join(tmpdir(),'mijie-build-path-'));t.after(()=>rmSync(fixture,{recursive:true,force:true}));
 const root=join(fixture,'project');mkdirSync(root);
 for(const path of ['dist','dist-staging','dist-staging/nested'])assert.equal(validateBuildDirectory(root,join(root,path)),resolve(root,path));
 for(const path of [root,join(root,'src'),join(root,'dist/../src'),join(fixture,'dist-outside'),join(root,'../project-sibling/dist')])assert.throws(()=>validateBuildDirectory(root,path),/inside the project/);
});

test('build refuses an output redirected through a directory link outside the project',t=>{
 const fixture=mkdtempSync(join(tmpdir(),'mijie-build-link-'));t.after(()=>rmSync(fixture,{recursive:true,force:true}));
 const root=join(fixture,'project'),outside=join(fixture,'outside');mkdirSync(root);mkdirSync(outside);
 symlinkSync(outside,join(root,'dist-link'),process.platform==='win32'?'junction':'dir');
 assert.throws(()=>validateBuildDirectory(root,join(root,'dist-link')),/resolves outside/);
 assert.throws(()=>validateBuildDirectory(root,join(root,'dist-link/new-build')),/resolves outside/);
});
