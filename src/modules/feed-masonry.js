const collections={
 info:{grid:'.info-stream-grid',card:'[data-info-item]',column:'info-stream-column',count:'--info-columns'},
 community:{grid:'.community-feed',card:'.community-card',column:'community-feed-column',count:'--feed-columns'}
};

// Append into the shortest existing column; loading another batch never moves old cards.
export function mountFeedMasonry(region,type){
 const collection=collections[type];
 const grid=region.querySelector(collection.grid);
 if(!grid)return {append(){},destroy(){}};
 const doc=grid.ownerDocument,view=doc.defaultView;
 let columns=[...grid.querySelectorAll(':scope > .'+collection.column)],order=0,active=true;
 for(const card of grid.querySelectorAll(collection.card)){
  if(card.dataset.feedOrder===undefined)card.dataset.feedOrder=String(order);
  order=Math.max(order,Number(card.dataset.feedOrder)+1);
 }
 function appendNode(card){
  const column=columns.reduce((best,next)=>next.getBoundingClientRect().height<best.getBoundingClientRect().height?next:best);
  column.append(card);
 }
 function layout(){
  if(!active)return;
  const count=Number(view.getComputedStyle(grid).getPropertyValue(collection.count))||3;
  if(columns.length===count)return;
  const cards=[...grid.querySelectorAll(collection.card)].sort((a,b)=>Number(a.dataset.feedOrder)-Number(b.dataset.feedOrder));
  const anchor=cards.filter(card=>card.getBoundingClientRect().bottom>0).sort((a,b)=>Math.abs(a.getBoundingClientRect().top)-Math.abs(b.getBoundingClientRect().top))[0];
  const oldTop=anchor?.getBoundingClientRect().top,preserve=columns.length>0,focus=doc.activeElement,scroll=view.scrollY;
  columns=Array.from({length:count},()=>{const column=doc.createElement('div');column.className=collection.column;return column;});
  grid.dataset.masonry='1';
  grid.replaceChildren(...columns);
  for(const card of cards)appendNode(card);
  if(preserve&&anchor)view.scrollBy({top:anchor.getBoundingClientRect().top-oldTop,behavior:'instant'});
  else if(view.scrollY!==scroll)view.scrollTo({top:scroll,behavior:'instant'});
  if(focus?.isConnected&&focus!==doc.body&&doc.activeElement!==focus)focus.focus({preventScroll:true});
 }
 layout();
 const observer=typeof view.ResizeObserver==='function'?new view.ResizeObserver(layout):null;
 observer?.observe(grid);view.addEventListener('resize',layout);
 return {
  append(html){
   const template=doc.createElement('template');template.innerHTML=html;
   for(const card of template.content.querySelectorAll(collection.card)){card.dataset.feedOrder=String(order++);appendNode(card);}
  },
  destroy(){active=false;observer?.disconnect();view.removeEventListener('resize',layout);}
 };
}
