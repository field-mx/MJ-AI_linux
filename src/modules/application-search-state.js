import {applicationSearchKey as key} from './application-search-context.js';
export function createApplicationSearchState(){
 const states=new Map();
 function capture(root,route){
  const region=root?.querySelector('[data-application-search]');if(route.view!=='info'||route.mode!=='search'||!region)return;
  const doc=root.ownerDocument,focus=doc.activeElement,inside=region.contains(focus),view=doc.defaultView;
  states.set(key(route),{fields:[...region.querySelectorAll('#application-search-filters input[name],#application-search-filters select[name]')].map(node=>[node.name,node.value]),opened:[...region.querySelectorAll('[data-search-source]')].map(node=>[node.dataset.searchSource,node.open]),scroll:view.scrollY,focus:inside?{id:focus.id,summary:focus.matches('summary')?focus.parentElement?.dataset.searchSource:null,href:focus.matches('a')?focus.getAttribute('href'):null,card:focus.closest('[data-search-result]')?.dataset.searchResult}:null});
  if(states.size>20)states.delete(states.keys().next().value);
 }
 function restore(root,route,{initialFocus}={}){
  if(route.view!=='info'||route.mode!=='search')return;const saved=states.get(key(route)),region=root.querySelector('[data-application-search]');if(!saved||!region)return;
  for(const [name,value]of saved.fields){const node=[...region.querySelectorAll('input[name],select[name]')].find(input=>input.name===name);if(node&&(!node.options||[...node.options].some(option=>option.value===value)))node.value=value;}
  for(const [id,open]of saved.opened){const node=[...region.querySelectorAll('[data-search-source]')].find(details=>details.dataset.searchSource===id);if(node)node.open=open;}
  const doc=root.ownerDocument;if(doc.activeElement?.matches('input,textarea,select')||doc.querySelector('dialog[open]')||doc.activeElement!==doc.body&&doc.activeElement!==initialFocus)return;
  if(saved.focus){const state=saved.focus,card=state.card?[...region.querySelectorAll('[data-search-result]')].find(node=>node.dataset.searchResult===state.card)||region:region;const target=(state.id?[...region.querySelectorAll('[id]')].find(node=>node.id===state.id):null)||(state.summary?[...region.querySelectorAll('[data-search-source]')].find(node=>node.dataset.searchSource===state.summary)?.querySelector('summary'):null)||(state.href?[...card.querySelectorAll('a')].find(node=>node.getAttribute('href')===state.href):null)||region.querySelector('[data-search-notice]');if(target?.matches('[data-search-notice]')&&!target.textContent.trim())target.textContent='原来阅读的入口已变化，请从当前结果继续浏览。';target?.focus({preventScroll:true});}
  doc.defaultView.scrollTo({top:saved.scroll,behavior:'instant'});
 }
 function retainFailure(html,route,root){
  if(route.view!=='info'||route.mode!=='search')return html;const current=root.querySelector('[data-application-search]');if(!current)return html;
  let applied;try{applied=JSON.parse(current.dataset.searchQuery);}catch{return html;}if(key(applied)!==key(route))return html;
  const template=root.ownerDocument.createElement('template');template.innerHTML=html;const incoming=template.content.querySelector('[data-application-search]');if(incoming?.dataset.searchReadFailure!=='true')return html;
  const retained=current.cloneNode(true);retained.dataset.searchError='true';retained.dataset.searchReadFailure='true';const notice=retained.querySelector('[data-search-notice]');if(notice){notice.textContent='本次检索暂未同步，保留上次同一条件的结果和输入，可重新读取。';notice.dataset.searchReadError='true';}incoming.replaceWith(retained);return template.innerHTML;
 }
 return{capture,restore,retainFailure};
}
