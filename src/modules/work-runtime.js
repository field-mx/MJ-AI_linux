import {h} from './shared-ui.js';

export const deployLabels={local_package:'本地程序',online_service:'在线服务',open_source:'开源分享',prompt_skill:'Skill / 提示词'};
export const runtimeLabels={static_web:'纯前端网页应用',python_backend:'Python 后端程序',node_backend:'Node 后端程序',other_binary:'其他本地程序',none:'无运行环境'};
export const runtimeStatusLabels={none:'未托管',external_live:'外部在线',static_sandbox:'静态沙箱在线',queued_for_sandbox:'待专用服务器托管',top10_hosted:'Top 10 专用服务器在线'};
export const manifestLabels={entryFile:'入口文件',installCommand:'依赖安装命令',startCommand:'启动命令',envHints:'环境变量说明'};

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
 if(work?.runtimeStatus!=='static_sandbox'||!/^work_[a-f0-9-]{36}$/.test(work.id||''))return '';
 const url='/sandbox/works/'+work.id+'/index.html';
 if(work.sandboxUrl!==url)return '';
 return `<details class="work-runtime-preview"><summary>查看已发布的静态应用</summary>
  <iframe title="${h(work.title||'静态应用预览')}" src="${h(url)}" sandbox="allow-scripts allow-forms" referrerpolicy="no-referrer" loading="lazy"></iframe>
 </details>`;
}
