import {infoFeedKey} from './info-feed-data.js';
import {h} from './shared-ui.js';
const storageKey='mijie.info-feed.positions.v1',entries=new Map();
const text=value=>typeof value==='string'&&value.length<=3000;
function readPositions(){
 try{
  const values=JSON.parse(globalThis.sessionStorage?.getItem(storageKey)||'[]');if(!Array.isArray(values))return;
  for(const row of values.slice(-20)){
   if(!Array.isArray(row)||row.length!==2||!text(row[0]))continue;
   const value=row[1];if(!value||typeof value!=='object'||!Number.isFinite(value.scroll)||value.scroll<0||value.scroll>1e8||value.top!=null&&(!Number.isFinite(value.top)||Math.abs(value.top)>1e8))continue;
   if(!Array.isArray(value.fields)||value.fields.length>3||value.fields.some(x=>!Array.isArray(x)||x.length!==2||!['q','industry','task'].includes(x[0])||!text(x[1])))continue;
   if(!Array.isArray(value.opened)||value.opened.length>50||value.opened.some(x=>!Array.isArray(x)||x.length!==2||!text(x[0])||typeof x[1]!=='boolean'))continue;
   if(value.anchor!=null&&!text(value.anchor)||value.focusCard!=null&&!text(value.focusCard)||value.filterOpen!=null&&typeof value.filterOpen!=='boolean'||value.channelScroll!=null&&(!Number.isFinite(value.channelScroll)||value.channelScroll<0||value.channelScroll>1e8))continue;
   const loadedPages=Number.isSafeInteger(value.loadedPages)&&value.loadedPages>0?Math.min(value.loadedPages,10000):1;
   entries.set(row[0],{scroll:value.scroll,top:value.top,anchor:value.anchor,focusCard:value.focusCard,fields:value.fields,opened:value.opened,filterOpen:value.filterOpen,channelScroll:value.channelScroll,loadedPages});
  }
 }catch{/* Storage denial keeps the current tab's in-memory reading state usable. */}
}
readPositions();
export function infoFeedRestoreDepth(route){return entries.get(infoFeedKey(route))?.loadedPages||1;}
export function captureInfoFeed(root,route){
 if(!root)return;const doc=root.ownerDocument,view=doc.defaultView,focus=doc.activeElement,card=focus?.closest?.('[data-info-item]'),anchor=[...root.querySelectorAll('[data-info-item]')].find(node=>node.getBoundingClientRect().bottom>0),form=root.querySelector('#info-feed-filters');
 const saved={scroll:view.scrollY,anchor:anchor?.dataset.infoItem,top:anchor?.getBoundingClientRect().top,focusCard:card?.dataset.infoItem,fields:[...form?.querySelectorAll('input[name]:not([type=hidden]),select[name]')||[]].map(node=>[node.name,node.value]),opened:[...root.querySelectorAll('[data-info-evidence]')].map(node=>[node.dataset.infoEvidence,node.open]).slice(0,50),filterOpen:root.querySelector('.info-stream-filter')?.open,channelScroll:root.querySelector('.info-stream-channels')?.scrollLeft,loadedPages:Math.min(Number(root.dataset.infoLoadedPages)||1,10000)};
 entries.delete(infoFeedKey(route));entries.set(infoFeedKey(route),saved);if(entries.size>20)entries.delete(entries.keys().next().value);
 try{globalThis.sessionStorage?.setItem(storageKey,JSON.stringify([...entries]));}catch{/* The in-memory snapshot remains available. */}
}
export function restoreInfoFeed(root,route,{preserveViewport=false,initialFocus}={}){
 const saved=entries.get(infoFeedKey(route));if(!saved)return;const doc=root.ownerDocument,view=doc.defaultView;
 const focus=doc.activeElement,editing=root.contains?.(focus)&&focus?.matches?.('input,textarea,select');
 if(!editing)for(const [name,value]of saved.fields){const node=[...root.querySelectorAll('#info-feed-filters [name]')].find(node=>node.name===name);if(!node)continue;if(node.options&&![...node.options].some(option=>option.value===value))node.insertAdjacentHTML('beforeend','<option value="'+h(value)+'">当前筛选（分类暂未读取）</option>');node.value=value;}
 const filter=root.querySelector('.info-stream-filter'),channels=root.querySelector('.info-stream-channels');if(filter&&!filter.contains?.(focus))filter.open=saved.filterOpen;if(channels)channels.scrollLeft=saved.channelScroll||0;
 for(const [id,open]of saved.opened){const node=[...root.querySelectorAll('[data-info-evidence]')].find(node=>node.dataset.infoEvidence===id);if(node&&!node.contains?.(focus))node.open=open;}
 const externalFocus=focus!==doc.body&&focus!==doc.documentElement;
 if(preserveViewport||externalFocus&&focus!==initialFocus||doc.querySelector('dialog[open]'))return;
 const cards=[...root.querySelectorAll('[data-info-item]')],anchor=cards.find(node=>node.dataset.infoItem===saved.anchor),focused=cards.find(node=>node.dataset.infoItem===saved.focusCard);
 if(saved.focusCard&&!focused){const notice=root.querySelector('[data-info-notice]');notice.textContent='原先阅读的资料已不在此页，请从当前内容继续。';notice.classList.remove('is-quiet');notice.focus({preventScroll:true});notice.scrollIntoView({block:'nearest'});return;}
 if(!externalFocus)focused?.querySelector('.info-stream-title')?.focus({preventScroll:true});view.scrollTo({top:Math.max(0,anchor?view.scrollY+anchor.getBoundingClientRect().top-saved.top:saved.scroll),behavior:'instant'});
}
