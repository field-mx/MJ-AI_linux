const edge=14;
const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const center=rect=>({x:rect.left+rect.width/2,y:rect.top+rect.height/2});
const timing={open:300,close:230,easing:'cubic-bezier(.22,1,.36,1)'};
const fade=[{opacity:0},{opacity:1}];
const markerBox=button=>(button.querySelector('.atlas-bubble, .learn-history-logo, img, .atlas-wordmark')||button).getBoundingClientRect();

function createCardMotion(){
 let modal,options,current,closing,completeClose;
 const canAnimate=()=>typeof modal?.animate==='function'&&!matchMedia('(prefers-reduced-motion: reduce)').matches;
 function cancelAnimation(){
  const previous=current;current=null;
  previous?.main.cancel();previous?.backdrop?.cancel();
 }
 function play(frames,duration,open){
  const config={duration,easing:timing.easing};
  const main=modal.animate(frames,config);
  let backdrop;
  if(options.backdrop)try{backdrop=modal.animate(open?fade:[...fade].reverse(),{...config,pseudoElement:'::backdrop'});}catch{/* An unsupported backdrop animation need not interrupt the card. */}
  const pair={main,backdrop};current=pair;
  if(open)main.finished.then(()=>{if(current===pair&&!closing)cancelAnimation();},()=>{});
  return pair;
 }
 function reset(){
  cancelAnimation();
  options?.cleanup?.();
  modal?.classList.remove('is-closing');
  modal=options=null;
  const complete=completeClose;
  completeClose=closing=null;
  complete?.();
 }
 function finish(target){
  if(modal===target){if(target.open)target.close();reset();}
 }
 function frames(source){
  try{return source&&options.frames?.(modal,source)||fade;}catch{return fade;}
 }
 return {
  open(dialog,settings){
   reset();
   modal=dialog;options=settings;
   dialog.showModal();
   options.beforeMeasure?.();
   const source=options.source();
   options.position?.(modal,source);
   if(canAnimate())try{play(frames(source),timing.open,true);}catch{/* Keep the usable dialog when animation is unavailable. */}
  },
  close(){
   if(closing)return closing;
   if(!modal?.open)return Promise.resolve();
   const target=modal;
   const wait=new Promise(resolve=>{completeClose=resolve;});closing=wait;
   modal.classList.add('is-closing');
   try{
    if(!canAnimate()){finish(target);return wait;}
    const source=options.source();
    if(source&&current?.main.playState==='running'){
     // Reverse from the exact current progress when close interrupts an opening.
     current.main.reverse();
     current.backdrop?.reverse();
     current.main.finished.then(()=>finish(target),()=>finish(target));
    }else{
     cancelAnimation();
     play([...frames(source)].reverse(),timing.close,false).main.finished.then(()=>finish(target),()=>finish(target));
    }
   }catch{finish(target);}
   return wait;
  },
  reposition(){
   if(!modal?.open)return;
   if(closing){finish(modal);return;}
   cancelAnimation();
   options.position?.(modal,options.source());
  },
  reset
 };
}

function markerFrames(modal,source){
 const panel=modal.getBoundingClientRect();
 const logo=modal.querySelector('[data-marker-card-logo]').getBoundingClientRect();
 const from=center(source),x=logo.left-panel.left,y=clamp(logo.top-panel.top,12,panel.height-logo.height-12);
 const anchorX=x+logo.width/2,anchorY=y+logo.height/2;
 const origin=`${anchorX}px ${anchorY}px`;
 const scale=clamp(Math.min(source.width/logo.width,source.height/logo.height),.1,1.25);
 return [{
  transformOrigin:origin,
  transform:`translate(${from.x-panel.left-anchorX}px,${from.y-panel.top-anchorY}px) scale(${scale})`,
  clipPath:`inset(${y}px ${panel.right-logo.right}px ${panel.height-y-logo.height}px ${x}px round 50%)`
 },{transformOrigin:origin,transform:'translate(0, 0) scale(1)',clipPath:'inset(0px 0px 0px 0px round 20px)'}];
}

export function createMarkerCardMotion(){
 const motion=createCardMotion();
 return {...motion,open(dialog,button){
  motion.reset();
  dialog.classList.add('is-marker-card');
  button.setAttribute('aria-expanded','true');
  motion.open(dialog,{
   source:()=>button.isConnected?markerBox(button):null,frames:markerFrames,
   position(modal,source){
    if(!source)return;
    const box=modal.getBoundingClientRect(),anchor=center(source);
    const left=clamp(anchor.x-36,edge,document.documentElement.clientWidth-box.width-edge);
    const top=clamp(anchor.y-36,edge,innerHeight-box.height-edge);
    modal.style.setProperty('--marker-card-left',left+'px');modal.style.setProperty('--marker-card-top',top+'px');
   },
   cleanup(){
    button.setAttribute('aria-expanded','false');
    dialog.classList.remove('is-marker-card');
    dialog.style.removeProperty('--marker-card-left');dialog.style.removeProperty('--marker-card-top');
   }
  });
  dialog.scrollTop=0;
 }};
}

const communityCover=card=>{
 const cover=card.querySelector('.community-card-cover');
 return cover?.querySelector('.community-image img:not([hidden])')?cover:null;
};

export function createCommunityCardMotion(getCover=communityCover){
 const motion=createCardMotion();
 return {...motion,open(dialog,getCard,beforeMeasure){
  motion.open(dialog,{
   backdrop:true,beforeMeasure,
   source(){
    const card=getCard(),element=card&&(getCover(card)||card);
    if(!element?.isConnected)return null;
    const rect=element.getBoundingClientRect();
    if(!rect.width||!rect.height||rect.bottom<=0||rect.top>=innerHeight||rect.right<=0||rect.left>=innerWidth)return null;
    return {rect,radius:parseFloat(getComputedStyle(card).borderTopLeftRadius)||0};
   },
   frames(modal,{rect,radius}){
    const panel=modal.getBoundingClientRect();
    if(!panel.width||!panel.height)return fade;
    const x=rect.width/panel.width,y=rect.height/panel.height,targetRadius=getComputedStyle(modal).borderTopLeftRadius;
    return [{
     transformOrigin:'0 0',
     transform:`translate(${rect.left-panel.left}px,${rect.top-panel.top}px) scale(${x},${y})`,
     borderRadius:`${radius/x}px / ${radius/y}px`
    },{transformOrigin:'0 0',transform:'none',borderRadius:targetRadius}];
   }
  });
 }};
}
