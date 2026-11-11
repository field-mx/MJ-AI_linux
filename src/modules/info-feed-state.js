import {infoFeedKey} from './info-feed-data.js';
import {h} from './shared-ui.js';
const entries=new Map();
export function captureInfoFeed(root,route){
 if(!root)return;const doc=root.ownerDocument,view=doc.defaultView,focus=doc.activeElement,card=focus?.closest?.('[data-info-item]'),anchor=[...root.querySelectorAll('[data-info-item]')].find(node=>node.getBoundingClientRect().bottom>0),form=root.querySelector('#info-feed-filters');
 const saved={scroll:view.scrollY,anchor:anchor?.dataset.infoItem,top:anchor?.getBoundingClientRect().top,focusCard:card?.dataset.infoItem,fields:[...form?.querySelectorAll('[name]')||[]].map(node=>[node.name,node.value]),opened:[...root.querySelectorAll('[data-info-evidence]')].map(node=>[node.dataset.infoEvidence,node.open]),filterOpen:root.querySelector('.info-stream-filter')?.open,channelScroll:root.querySelector('.info-stream-channels')?.scrollLeft};
 entries.delete(infoFeedKey(route));entries.set(infoFeedKey(route),saved);if(entries.size>20)entries.delete(entries.keys().next().value);
}
export function restoreInfoFeed(root,route,{preserveViewport=false}={}){
 const saved=entries.get(infoFeedKey(route));if(!saved)return;const doc=root.ownerDocument,view=doc.defaultView;
 const focus=doc.activeElement,editing=root.contains?.(focus)&&focus?.matches?.('input,textarea,select');
 if(!editing)for(const [name,value]of saved.fields){const node=[...root.querySelectorAll('#info-feed-filters [name]')].find(node=>node.name===name);if(!node)continue;if(node.options&&![...node.options].some(option=>option.value===value))node.insertAdjacentHTML('beforeend','<option value="'+h(value)+'">当前筛选（分类暂未读取）</option>');node.value=value;}
 const filter=root.querySelector('.info-stream-filter'),channels=root.querySelector('.info-stream-channels');if(filter&&!filter.contains?.(focus))filter.open=saved.filterOpen;if(channels)channels.scrollLeft=saved.channelScroll||0;
 for(const [id,open]of saved.opened){const node=[...root.querySelectorAll('[data-info-evidence]')].find(node=>node.dataset.infoEvidence===id);if(node&&!node.contains?.(focus))node.open=open;}
 if(preserveViewport||focus!==doc.body&&focus!==doc.documentElement||doc.querySelector('dialog[open]'))return;
 const cards=[...root.querySelectorAll('[data-info-item]')],anchor=cards.find(node=>node.dataset.infoItem===saved.anchor),focused=cards.find(node=>node.dataset.infoItem===saved.focusCard);
 if(saved.focusCard&&!focused){const notice=root.querySelector('[data-info-notice]');notice.textContent='原先阅读的资料已不在此页，请从当前内容继续。';notice.classList.remove('is-quiet');notice.focus({preventScroll:true});notice.scrollIntoView({block:'nearest'});return;}
 focused?.querySelector('.info-stream-title')?.focus({preventScroll:true});view.scrollTo({top:Math.max(0,anchor?view.scrollY+anchor.getBoundingClientRect().top-saved.top:saved.scroll),behavior:'instant'});
}
