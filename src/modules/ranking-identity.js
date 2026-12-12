// Stable company identities shared by every ranking section and filter state.
const known={ByteDance:'#d94862',Tencent:'#2474b5',Anthropic:'#e87500',OpenAI:'#007a4d',Google:'#1762d4',Meta:'#9d6be6',Kimi:'#d84fa5',Alibaba:'#b9bf00',DeepSeek:'#6930b8','Z AI':'#78a22f',MiniMax:'#00a8a0',StepFun:'#bc744d',Xiaomi:'#ffb180',NVIDIA:'#b3cc57',Mistral:'#e497e0',xAI:'#ab9e9b',Microsoft:'#6fafd6',Reflection:'#db1f34','Thinking Machines':'#705440','Institute of Foundation Models':'#273344'};
const aliases={'bytedance':'ByteDance','tencent':'Tencent','anthropic':'Anthropic','openai':'OpenAI','google':'Google','google deepmind':'Google','meta':'Meta','meta ai':'Meta','kimi':'Kimi','moonshot ai':'Kimi','moonshot':'Kimi','alibaba':'Alibaba','alibaba / qwen':'Alibaba','alibaba cloud':'Alibaba','qwen':'Alibaba','deepseek':'DeepSeek','deepseek ai':'DeepSeek','z ai':'Z AI','z.ai':'Z AI','zhipu ai':'Z AI','minimax':'MiniMax','stepfun':'StepFun','xiaomi':'Xiaomi','nvidia':'NVIDIA','mistral':'Mistral','mistral ai':'Mistral','xai':'xAI','spacexai':'xAI','microsoft':'Microsoft','microsoft research':'Microsoft','z.ai (zhipu ai)':'Z AI','google deepmind,google':'Google','thinking machines':'Thinking Machines'};
export function canonicalMaker(value){const name=String(value||'来源未提供机构').trim();return Object.hasOwn(aliases,name.toLowerCase())?aliases[name.toLowerCase()]:name;}
export function makerColor(value){const name=canonicalMaker(value);if(Object.hasOwn(known,name))return known[name];if(name==='来源未提供机构')return '#747b75';let hash=2166136261;for(const c of name)hash=Math.imul(hash^c.codePointAt(0),16777619)>>>0;return `hsl(${hash%360} ${38+hash%12}% ${36+hash%9}%)`;}
export function preparePlotPoints(entries,mode='cost'){
 const ranked=entries.filter(e=>Number.isFinite(e.score)).map((e,i)=>({...e,inputIndex:i})).sort((a,b)=>b.score-a.score||a.inputIndex-b.inputIndex).map((e,i)=>({...e,position:i+1}));
 const points=ranked.map(e=>({...e,xValue:mode==='release'?(e.releasedAt?Date.parse(e.releasedAt):NaN):e.taskCost})).filter(e=>Number.isFinite(e.xValue)&&(mode==='release'||e.xValue>=0));
 const groups=new Map();for(const p of points){const key=p.xValue+':'+p.score;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(p);}
 return points.map(p=>{const group=groups.get(p.xValue+':'+p.score),i=group.findIndex(e=>e.modelId===p.modelId);return {...p,opacity:Math.max(.16,Math.pow(.58,i)),radius:Math.min(18,5+i*2),overlapIds:group.map(e=>e.modelId),overlapIndex:i};});
}
export function leaderConnections(points){
 const companies=new Map();
 for(const point of [...points].sort((a,b)=>a.position-b.position)){
  const maker=canonicalMaker(point.creatorName);if(maker==='来源未提供机构')continue;
  if(!companies.has(maker))companies.set(maker,{maker,points:[]});companies.get(maker).points.push(point);
 }
 return [...companies.values()].filter(company=>company.points.length>=2).slice(0,3).map(company=>({...company,points:company.points.sort((a,b)=>a.xValue-b.xValue||a.position-b.position)}));
}

const logos={Anthropic:'anthropic',OpenAI:'openai',Google:'google',Meta:'meta',Kimi:'kimi',Alibaba:'qwen',DeepSeek:'deepseek','Z AI':'zai',MiniMax:'minimax',StepFun:'stepfun',Xiaomi:'xiaomi',NVIDIA:'nvidia',Mistral:'mistral',xAI:'xai',Microsoft:'microsoft',Reflection:'reflection','Thinking Machines':'thinkingmachines','Institute of Foundation Models':'ifm'};
export function makerLogo(value){const slug=logos[canonicalMaker(value)];return slug?'assets/portal/logos/'+slug+'.svg':null;}
