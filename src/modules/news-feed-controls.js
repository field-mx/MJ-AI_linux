import {request} from './api-client.js';
export function newsRefreshMessage(state){
 const r=state.lastResult;if(!r)return '尚无来源检查记录，可手动刷新。';
 if(r.succeeded===0)return '本次来源暂不可用，已保留原有资讯。';
 const changes=[r.added?`新增 ${r.added} 条`:'',r.updated?`更新 ${r.updated} 条`:''].filter(Boolean).join('，');
 return (changes?`已同步：${changes}，当前筛选已保留。`:'已检查来源，暂未发现新的公开内容变化。')+(r.failed?` ${r.failed} 个来源暂不可用，已保留其历史内容。`:'')+(r.conflicts?' 存在与本站编辑不同的源字段，已保留编辑内容，请核对原文。':'');
}
export function mountNewsFeedControls(root,{onUpdated,onNotice=()=>{}}){
 const feed=root.querySelector('[data-news-feed]');if(!feed)return()=>{};
 const button=feed.querySelector('[data-news-refresh]'),label=feed.querySelector('[data-news-refresh-status]'),controller=new AbortController();let active=true,busy=false;
 const initialCompleted=feed.dataset.newsCompleted;
 const initialRevision=Number(feed.dataset.newsRevision||0);
 const message=(text,persist=true)=>{if(active&&label)label.textContent=text;if(persist)onNotice(text);};
 const pause=()=>new Promise(resolve=>{const done=()=>{controller.signal.removeEventListener('abort',cancel);resolve();},t=setTimeout(done,1500),cancel=()=>{clearTimeout(t);done();};controller.signal.addEventListener('abort',cancel,{once:true});});
 async function refresh(manual=false){
  if(!active||busy||document.hidden&&!manual||!manual&&(document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')))return;busy=true;button.disabled=true;button.setAttribute('aria-busy','true');
  try{
   if(manual)message('正在抓取最新 AI 内容…',false);
   let state=await request(manual?'/api/public/news/refresh':'/api/public/news/status',{signal:controller.signal,...(manual?{method:'POST',body:'{}'}:{})});
   while(active&&state.status==='running'){message('正在检查公开来源，请稍候…',false);await pause();if(!active)return;state=await request('/api/public/news/status',{signal:controller.signal});}
   if(!active)return;if(state.lastError)throw Error(state.lastError);
   const result=state.lastResult;
   const text=newsRefreshMessage(state);
   if(manual||state.lastCompletedAt!==initialCompleted)message(text);
   if(state.lastCompletedAt&&state.lastCompletedAt!==initialCompleted||Number(state.revision||0)!==initialRevision){if(!manual&&(document.activeElement?.matches('input,textarea,select')||document.querySelector('dialog[open]')))return;await onUpdated(state);}
  }catch(error){if(error.name!=='AbortError'&&active){console.warn('News refresh failed',error);message('更新暂时未完成，已保留当前内容，可稍后重试。');}}
  finally{busy=false;if(active){button.disabled=false;button.setAttribute('aria-busy','false');}}
 }
 const click=event=>{if(event.target.closest('[data-news-refresh]')){event.preventDefault();refresh(true);}};
 const visible=()=>{if(!document.hidden)refresh(false);};
 root.addEventListener('click',click);document.addEventListener('visibilitychange',visible);const timer=setInterval(()=>refresh(false),60000);
 if(feed.dataset.newsRefreshState==='running')refresh(false);
 return()=>{active=false;controller.abort();clearInterval(timer);root.removeEventListener('click',click);document.removeEventListener('visibilitychange',visible);};
}
