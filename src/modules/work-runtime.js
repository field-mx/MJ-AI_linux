import {external,h} from './shared-ui.js';
import {publicWorkHttps} from './work-link-policy.js';
import {workLocalSandbox} from './work-public-media.js';

export const deployLabels={local_package:'本地程序',online_service:'在线服务',open_source:'开源分享',prompt_skill:'Skill / 提示词'};
export const runtimeLabels={static_web:'纯前端网页应用',python_backend:'Python 后端程序',node_backend:'Node 后端程序',other_binary:'其他本地程序',none:'无运行环境'};
export const runtimeStatusLabels={none:'未托管',external_live:'外部在线',static_sandbox:'静态沙箱在线',queued_for_sandbox:'待专用服务器托管',top10_hosted:'Top 10 专用服务器在线'};
export const manifestLabels={entryFile:'入口文件',installCommand:'依赖安装命令',startCommand:'启动命令',envHints:'环境变量说明'};

export const staticPackageHint='已识别为纯前端网页应用 · 过审后访客可直接在站内试用，也可下载 ZIP';

export function detectedRuntime(pkg){
 if(pkg?.detectedRuntime==='python_backend'||pkg?.detectedRuntime==='node_backend')return pkg.detectedRuntime;
 if(pkg?.hasIndexHtml===true&&pkg.hasServerScripts===false&&(!pkg.detectedRuntime||pkg.detectedRuntime==='static_web'))return 'static_web';
 return 'unknown';
}

export function formatWorkFileSize(bytes){
 if(bytes<1024)return bytes+' B';
 if(bytes<1024*1024)return (bytes/1024).toFixed(1)+' KB';
 return (bytes/(1024*1024)).toFixed(1)+' MB';
}

export function renderWorkDemo(media){
 if(!/^\/api\/public\/works\/media\/[a-f0-9-]{36}$/.test(media?.url||''))return '';
 return media.mimeType.startsWith('video/')
  ?`<video class="work-demo-media" controls muted loop playsinline preload="metadata" src="${h(media.url)}" aria-label="作品演示视频"></video>`
  :`<img class="work-demo-media" src="${h(media.url)}" alt="作品演示动图">`;
}

export function renderWorkSandbox(work){
 const url=work&&workLocalSandbox(work);
 if(!url)return '';
 return `<details class="work-runtime-preview"><summary>查看已发布的静态应用</summary>
  <iframe title="${h(work.title||'静态应用预览')}" src="${h(url)}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" loading="lazy"></iframe>
 </details>`;
}

export function renderWorkReleasePlan(work,{review=false}={}){
 const modes=Array.isArray(work.deployMode)?work.deployMode:[work.deployMode];
 const local=modes.includes('local_package');
 const source=modes.includes('open_source');
 const {packageFile:pkg,runtimeType,type}=work;
 const backend=['python_backend','node_backend'].includes(runtimeType);
 const published=review&&work.status==='published';
 const demo=publicWorkHttps(work.demoUrl);
 const hosted=published&&work.runtimeStatus==='top10_hosted'&&publicWorkHttps(work.sandboxUrl);
 const rows=[];
 const add=(label,description,url='',linkLabel='')=>rows.push(
  `<li><strong>${h(label)}</strong><span>${h(description)}${review&&url?` ${external(url,linkLabel)}`:''}</span></li>`
 );

 const staticReady=runtimeType==='static_web'&&detectedRuntime(pkg)==='static_web';
 const staticLive=published&&Boolean(workLocalSandbox(work));
 if(runtimeType==='static_web'){
  add('站内在线体验',staticLive?'访客可从作品详情打开站内静态沙箱。'
   :staticReady?staticPackageHint
   :pkg?'静态 ZIP 需包含 index.html，且不能含服务端文件。'
   :'上传包含 index.html 的纯前端 ZIP，过审后可在站内体验。');
 }else if(local&&(!runtimeType||runtimeType==='none')){
  add('运行入口','请选择程序类型。');
 }
 if(modes.includes('online_service')||work.demoUrl){
  if(demo){
   const preference=staticLive||staticReady?'访客详情优先展示站内沙箱。'
    :hosted?'访客详情优先展示专用服务器。':'作品详情提供外部体验入口。';
   add('HTTPS 在线体验',`${preference}${published?'可再次人工打开复核。':'待人工打开验证。'}`,demo,'打开链接验收');
  }else{
   const hasInput=typeof work.demoUrl==='string'&&work.demoUrl.trim();
   add('HTTPS 在线体验',hasInput?'请填写有效的公网 HTTPS 体验链接。':'填写公网 HTTPS 体验链接后，由审核员打开验证。');
  }
 }
 if(pkg){
  const label=runtimeType==='other_binary'?'下载桌面 ZIP':backend?'下载程序 ZIP':'下载源码 ZIP';
  add(label,published?'访客可从作品详情下载。':'过审后访客可从作品详情下载。');
 }else if(local&&runtimeType!=='static_web'){
  add('ZIP 下载','上传 ZIP 后，访客可在过审后下载。');
 }
 if(backend){
  if(hosted){
   add('专用服务器在线','访客可在作品详情试用已配置的专用服务器。');
  }else{
   const queue=published?'已进入托管队列。':pkg?'过审后进入托管队列。':'上传程序 ZIP 并通过审核后可排队。';
   add('后端托管排队',queue+'进入 Star Top 10 后可由管理员配置专用服务器。');
  }
 }
 const repo=publicWorkHttps(work.repoUrl);
 if(repo)add('开源仓库','公开作品详情提供 Git 仓库入口。');
 else if(source&&!pkg)add('开源分享','填写公网 HTTPS Git 仓库链接，或上传 ZIP 源码包。');
 const download=publicWorkHttps(work.downloadUrl);
 if(download&&download!==repo)add('外部下载','公开作品详情提供外部下载入口。');
 if(work.installPrompt?.trim())add('安装提示词','公开作品详情提供安装提示词或命令。');
 else if(type==='skill')add('安装提示词','填好安装提示词或命令后，访客可一键复制。');

 return `<strong class="work-release-title">${published?'访客入口':'过审后访客能用什么'}</strong>
  ${rows.length?`<ul>${rows.join('')}</ul>`:'<p>暂无体验或下载入口。</p>'}`;
}
