import {createHash} from 'node:crypto';
import {cleanRssSummary} from './article-extract.mjs';
const entities={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
function plain(value=''){
 const decoded=value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(_,key)=>{if(key[0]!=='#')return entities[key.toLowerCase()]||'';const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));return n>0&&n<=0x10ffff?String.fromCodePoint(n):'';});
 return decoded.replace(/<(script|style)\b[\s\S]*?<\/\1>/gi,' ').replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
}
const field=(xml,key)=>plain(xml.match(new RegExp('<'+key+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+key+'>','i'))?.[1]||'');
const ai=/\bAI\b|\bLLM\b|\bAgents?\b|GPT|Claude|Gemini|Codex|DeepSeek|Qwen|Anthropic|OpenAI|NotebookLM|人工智能|智能体|大模型|生成式|提示词|机器学习|深度学习|具身智能|通义|千问|豆包|文心|智谱|可灵|海螺|天禧AI/i;
const brands=[['qwen',/Qwen|千问|通义/i],['deepseek',/DeepSeek|深度求索/i],['openai',/OpenAI|ChatGPT|GPT[-\s]?\d|Codex|Sora/i],['anthropic',/Anthropic|Claude/i],['google',/Gemini|Google AI|NotebookLM/i],['meta',/Meta|Llama/i],['mistral',/Mistral/i]];
function lens(text){
 if(/招股|IPO|融资|估值|财报|亏损/i.test(text))return '看懂 AI 行业变化，选工具更有依据';
 if(/电商|商品|商店|卖家|买家/.test(text))return '看看 AI 如何帮你处理电商运营中的琐事';
 if(/视频|图像|图片|绘图|3D|剪辑|多模态/i.test(text))return '用 AI 制作图片、视频，让创意更容易呈现';
 if(/语音|声音|朗读|转录|录音/.test(text))return '让 AI 帮你处理语音、记录与表达';
 if(/代码|编程|开发|网页|程序|Coding|Code|Codex/i.test(text))return '用 AI 写代码，把想法做成网页和工具';
 if(/数据|表格|预测|分析|概率|决策/.test(text))return '看看 AI 如何整理资料、辅助分析数据';
 if(/智能体|Agent|办公|工作流|协同|自动化/i.test(text))return '让 AI 协助处理多步工作，减少重复操作';
 if(/提示词|Prompt/i.test(text))return '学会描述需求，让 AI 更懂你想做什么';
 return '了解 AI 的新进展，找到与你工作有关的机会';
}
export function normalizePublicFeed(xml,source,now,{onRejected=()=>{}}={}){
 if(typeof xml!=='string'||/<!DOCTYPE|<!ENTITY/i.test(xml)||!/<rss[\s>]/i.test(xml)||!/<\/rss>\s*$/i.test(xml.trim()))throw Error('Invalid public RSS feed');
 const seen=new Set(),news=[];
 for(const match of xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)){
  const item=match[1],title=field(item,'title').slice(0,240),rawDesc=field(item,'content:encoded')||field(item,'description'),description=rawDesc,text=title+' '+description;
  if(!/[\u4e00-\u9fff]/.test(title)||!ai.test(title))continue;
  let url;try{url=new URL(field(item,'link'));}catch{continue;}
  if(url.protocol!=='https:'||url.username||url.password||!(source.articleHosts||[]).includes(url.hostname)||!(source.articlePaths||['/']).some(prefix=>url.pathname.startsWith(prefix)))continue;
  url.hash='';for(const key of [...url.searchParams.keys()])if(/^utm_|^(from|spm)$/i.test(key))url.searchParams.delete(key);
  const canonicalUrl=url.href;if(seen.has(canonicalUrl))continue;seen.add(canonicalUrl);
  const cleanedDesc=cleanRssSummary(description,220);
  const excerpt=/[\u4e00-\u9fff]/.test(cleanedDesc)&&cleanedDesc.length>20?cleanedDesc:`来源：${source.name}。${title}`;
  const published=field(item,'pubDate'),publishedAt=published&&!Number.isNaN(Date.parse(published))?new Date(published).toISOString():null;
  if(publishedAt&&Number.isFinite(Date.parse(now))&&Date.parse(publishedAt)>Date.parse(now)+5*60*1000){onRejected({reason:'future_date',canonicalUrl,publishedAt});continue;}
  news.push({id:'feed_'+createHash('sha256').update(canonicalUrl).digest('hex').slice(0,20),displayTitle:title,originalTitle:title,summary:excerpt,capabilityHeadline:lens(text),editorialInsight:null,sourceId:source.id,canonicalUrl,authorName:field(item,'dc:creator')||field(item,'author')||source.name,category:'AI资讯',industryIds:/电商|商品/.test(text)?['commerce']:/代码|编程|开发|网页/.test(text)?['software']:[],entityIds:brands.filter(([,re])=>re.test(text)).map(([id])=>id),publishedAt,fetchedAt:now,published:true,locale:'zh-CN',originalLanguage:'zh',dataMode:'live_cache',contentKind:'source_excerpt'});
  if(news.length>=24)break;
 }
 return {news};
}
