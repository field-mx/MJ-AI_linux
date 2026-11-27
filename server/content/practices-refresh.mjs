import {readFileSync} from 'node:fs';
import {withContentJobLock} from '../storage/content-job-lock.mjs';
import {practiceHash,practiceIndexPath,publishPracticeIndex,readPracticeIndex} from '../storage/practices-store.mjs';
import {canonicalPracticeUrl,editorialPractice,practiceConfig,practiceId,practiceIndustryNames,practiceInterval,practiceSourceNature,practiceUrlKey,validPracticeRecord,validatePracticeConfig} from '../domain/ai-practices.mjs';
import {fetchSource} from './fetch-source.mjs';

const parserVersion=practiceHash(readFileSync(new URL(import.meta.url),'utf8'));
const maxRows=120, maxBatch=4, maxSourceIndustry=16;
const ai=/\b(?:AI|GenAI|LLMs?|ML|RAG|GPT[-‐‑]?\d|ChatGPT|Codex|Copilot|OpenAI|Claude|Gemini|Qwen|DeepSeek|Bedrock|SageMaker|computer vision|machine learning|language model|artificial intelligence|foundation model|neural network)\b|人工智能|机器学习|深度学习|大模型|智能体|通义千问|豆包|智谱|可灵|具身智能|生成式/i;
const rejectHeadline=/(?:\bbuy now\b|early bird|affiliate|giveaway|\bfunding\b|markets? report|\broundup\b|\bwebinar\b|\bpodcast\b|re:invent|会议议程|活动报名|限时特惠|派早报|^press release|\bearn \$|课程促销|购买课程|免费领|抽奖|融资|招股|估值|\bpayday\b|稳赚|月入|躺赚|\bexploit\b|\bjailbreak\b|\bmalware\b|\bphishing\b|\bcyber defense\b|\bcybersecurity\b|\bweapons?\b|\bpathogen engineering\b|安全漏洞利用|武器|病原体设计)/i;
const promoHeadline=/^(?:introducing|announcing|meet)\b|正式发布|全新上线|全面升级/i;
const caseMethod=/\b(?:case stud(?:y|ies)|(?:has |have )?deployed|implemented|pilots?|piloted|rolled out|uses (?:AI|ChatGPT|Gemini|Claude|GPT|Bedrock|Copilot))\b|客户案例|实践案例|应用案例|(?:团队|企业|工厂|教师|开发者|创始人)(?:已经|已|用|采用|利用)|投入(?:使用|运营)|(?:做出|上线)了/i;
const sample=/\b(?:reference implementation|example|sample|scenario|in this post|in this tutorial|we demonstrate|proof of concept|prototype|step-by-step|walkthrough)\b|实践示例|教学示例|参考架构|搭建教程|概念验证|分步|原型/i;
const concrete=/\b(?:workflow|walkthrough|deployment|procedures?|benchmark|experiment|architecture|data(?:set| pipeline)|guide|integration|tutorial|evaluat\w*|analy[sz]\w*|submit\w*|transformed|pipeline|predict\w*|generat\w*|retriev\w*|classify|categorize|detect\w*|summariz\w*|automat\w*|test\w*|input|output)\b|步骤|方法|实践|教程|数据集|搭建|评估|复现|实例|应用案例|工作流|输入|输出|生产流程|测试|生成|预测|识别|审核|系统架构|代码|数据|配置/i;
const instructional=/\b(?:how to|guide to|tutorial|walkthrough|building|build|deploying|implementing|step.by.step|reference architecture|in this (?:post|tutorial))\b|如何|手把手|教程|搭建|配置|实操|复现|步骤/i;
const study=/\b(?:research|paper|preprint|benchmark|dataset|evaluation|experiment|reproducib\w*|methodology)\b|论文|研究|评测|基准|公开数据集|实验|预印本/i;
const solo=/\b(?:solopreneur|solo[- ]founder|solo business|one.person business|indie (?:hacker|developer)|freelanc\w*|small business(?: owner)?|micro.business|self.employed|independent creator)\b|个人创业|独立(?:开发者|创作者)|自由职业|一人公司|个体创业|个体户|小团队|小店主|小型企业/i;
const industryRules={
 commerce:[['电商',/\be[- ]?commerce\b|电商|线上零售/i],['商品目录',/\b(?:product catalog|product listings?|black friday)\b|商品(?:目录|详情|属性|分类|文案)/i],['零售或门店',/\b(?:retail(?:er|ers)?|shopping assistant|online store|store feedback|merchandising|fulfillment)\b|零售|门店|网店|商家/i],['购物和库存',/\b(?:checkout|inventory|product discover\w*)\b|购物|库存|导购/i]],
 marketing:[['营销或广告',/\b(?:marketing|advertising|advertisement|ad campaign|ad creative)\b|营销|广告|投放/i],['内容制作',/\b(?:content creation|storyboard|video production|copywriting|social media|creative asset)\b|内容创作|内容制作|文案|短视频|剪辑|分镜/i],['品牌推广',/\b(?:branding|brand guidelines|campaign brief|creative campaign)\b|品牌|推广|自媒体/i]],
 software:[['编程或开发',/\b(?:software development|software teams?|data engineering|coding|programming|developers?|code generation|code review|GitHub Actions|codebase)\b|软件开发|编程|代码|程序员/i],['构建或测试',/\b(?:unit tests?|CI\/CD|pull requests?|debugging|software engineering)\b|单元测试|代码审查|构建失败|软件工程|调试/i],['应用开发',/\b(?:web app|building applications?|developer workflow|application development|agent development|deploy an? (?:application|web service))\b|网页开发|应用开发|开发网站|接口开发/i]],
 manufacturing:[['制造或工业场景',/\b(?:manufacturing|manufacturers?|factory|factories|shop floor|industrial automation)\b|制造业|制造工厂|工业|生产车间|产线|装配线/i],['质检或设备维护',/\b(?:visual inspection|defect detection|predictive maintenance|manufacturing quality)\b|质检|缺陷检测|设备维护|预测性维护/i],['工厂设备与流程',/\b(?:industrial equipment|robotic production cell|production line|assembly line|machine operators?)\b|车间|工艺|设备异常/i]],
 education:[['教学或学习',/\b(?:education|classroom|teachers?|students?|tutoring|lesson planning|AI tutor)\b|教学|学习辅导|课堂|学生|教育|教案/i],['办公文档',/\b(?:office automation|AI approval|Google Workspace|spreadsheets?|workplace productivity|documents? workflow|meeting notes|knowledge manag\w*)\b|办公|表格|会议纪要|文档处理|知识管理/i],['协作流程',/\b(?:enterprise search|customer support|support agents?|contact center|document processing|team collaboration)\b|团队协作|自动化办公|文档检索/i]],
 research:[['科学研究或论文',/\b(?:scientific research|scientific discovery|AI for science|research workflow|academic paper|literature review)\b|科研|科学研究|文献综述|学术论文|论文整理/i],['模型评估或可复现实验',/\b(?:benchmarks?|evaluation dataset|model evaluation|reproducibility|experimental results)\b|模型评测|公开基准|实验结果|可复现|研究数据/i],['模拟与预测',/\b(?:weather forecasting|scientific simulation|time.series forecast\w*|science experiment)\b|气象预测|天气预报|科学实验|科学模拟|时间序列预测/i]]
};
const taskRules=[
 ['forecast',/\b(?:forecast\w*|time.series|predictive maintenance)\b|时间序列|预测维护|预测/i],
 ['programming',/\b(?:coding|software development|programming|code|debugging|developers?|CI\/CD|web app)\b|编程|代码|开发|调试/i],
 ['research',study],
 ['office',/\b(?:documents?|spreadsheets?|tutor\w*|classroom|meeting|office|knowledge base)\b|资料|教育|教案|表格|知识库|办公|会议|学生/i],
 ['agents',/\b(?:agents?|workflow|automat\w*|RAG|retrieval)\b|智能体|工作流|自动化|检索|分类/i],
 ['writing',/\b(?:writing|copywriting|draft\w*|copy|email)\b|文案|写作|起草|邮件/i],
 ['media',/\b(?:video|audio|image|multimodal|media)\b|视频|音频|图像|多模态/i],
 ['art',/\b(?:graphic design|creative assets|artwork|illustration|image generation)\b|平面设计|素材创意|插画|绘图/i],
 ['finance',/\b(?:accounting|bookkeeping|finance|expense report)\b|会计|财务|发票|开支/i],
 ['rendering',/\b(?:3d model|rendering|3d rendering)\b|建模|渲染/i]
];

function xmlText(raw=''){
 return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,(_,key)=>{
  if(key[0]!=='#')return ({amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '})[key.toLowerCase()];
  const value=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
  return value>0&&value<=0x10ffff?String.fromCodePoint(value):'';
 }).replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<[^>]+>/g,' ').replace(/[\p{Cc}\p{Cf}]/gu,' ').replace(/\s+/gu,' ').trim();
}
const xmlField=(block,key)=>xmlText(block.match(new RegExp('<'+key+'(?:\\s[^>]*?)?>([\\s\\S]*?)</'+key+'\\s*>','i'))?.[1]||'');
function originalDate(value,at){
 const time=Date.parse(value);
 return Number.isFinite(time)&&time>=Date.UTC(1990,0,1)&&time<=at+300000?new Date(time).toISOString():null;
}
function candidateUrl(value,source){
 const canonical=canonicalPracticeUrl(value);if(!canonical)return null;
 const url=new URL(canonical);
 return source.articleHosts.includes(url.hostname)&&source.articlePaths.some(prefix=>url.pathname.startsWith(prefix))?canonical:null;
}
function categoryMatches(title,description){
 return Object.entries(industryRules).map(([id,rules])=>{
  const byTitle=rules.filter(([,re])=>re.test(title)),byText=rules.filter(([,re])=>re.test(description));
  const matched=[...new Set([...byTitle,...byText].map(([label])=>label))];
  return {id,score:byTitle.length*3+byText.length,matched};
 }).filter(c=>c.score>=2).sort((a,b)=>b.score-a.score).slice(0,2);
}
function choosePractice({title,description,canonicalUrl,author,publishedAt},source,at){
 const body=description.slice(0,1400),text=title+' '+body,path=new URL(canonicalUrl).pathname;
 const publisherCase=source.casePaths?.some(prefix=>path.startsWith(prefix));
 const workspaceCase=source.id==='practice-google-cloud-news'&&path.startsWith('/products-and-platforms/products/workspace/')&&/stories\/?$/.test(path)&&/small businesses use Google Workspace with Gemini/i.test(body);
 if(title.length<8||body.length<28||!ai.test(text)||!concrete.test(body)&&!workspaceCase||rejectHeadline.test(title))return null;
 const publisherSlug=publisherCase?path.split('/').filter(Boolean).at(-1)?.replaceAll('-',' ')||'':'';
 const categories=categoryMatches(title+' '+publisherSlug,body);
 if(workspaceCase&&!categories.length)categories.push({id:'education',matched:['办公文档']});
 if(!categories.length)return null;
 const isResearch=study.test(body)&&categories.some(c=>c.id==='research')&&/\b(?:experiments?|method|data(?:set)?|study|benchmark|compar\w*)\b|实验|方法|数据|对比|评测/i.test(body);
 const explicitCase=/\bcase stud(?:y|ies)\b|客户案例|应用案例|实践案例/i.test(title+' '+body);
 const appliedByNamedUser=/^(?!(?:how|we|our|the|this|using)\b)[A-Z][A-Za-z &'.-]{1,38} (?:uses|automated|built|deployed|implemented|piloted)\b/.test(body)||explicitCase;
 const howToTitle=/^(?:how to|tutorial|guide to)\b|^(?:如何|手把手|教程)|该怎么/i.test(title);
 const namedTitleCase=/^how [A-Z][\w &'.-]{1,55} (?:uses|is using|deployed|implemented|pilots|built|automates)\b/.test(title);
 const isCase=!sample.test(title)&&(namedTitleCase||workspaceCase||publisherCase||explicitCase||caseMethod.test(title)&&!howToTitle||source.role==='organization-author'&&appliedByNamedUser&&!sample.test(text));
 const isTutorial=sample.test(text)||instructional.test(text)||/怎么|如何|how/i.test(title)&&/方法|步骤|流程|workflow|testing|code review/i.test(body);
 if(!isResearch&&!isCase&&!isTutorial||(promoHeadline.test(title)||/\b(?:we are|we[’']re) (?:announcing|launching|releasing)\b/.test(body))&&!isCase&&!isResearch&&!howToTitle)return null;
 const type=isResearch?'research':isCase?'case':'tutorial';
 const roles={case:'原文提供可识别的应用过程',tutorial:'原文提供操作方法或参考示例',research:'原文提供研究方法或评测资料'};
 const industryIds=categories.map(c=>c.id), category=practiceIndustryNames[industryIds[0]];
 const matchNames=categories.map(c=>practiceIndustryNames[c.id]+'（'+c.matched.slice(0,2).join('、')+'）').join('、');
 const summary=workspaceCase?'Google 介绍四家小企业用 Workspace 和 Gemini 分担重复工作，可查阅销售、办公和团队协作的例子。':category+' · '+categories[0].matched.slice(0,2).join('、')+'。';
 const practice={origin:'feed',type,role:source.role,sourceName:source.name,author:author||null,summary};
 const topicIds=[...(type==='case'?['public-practice']:[]),...((workspaceCase||solo.test(text))&&!isResearch?['solo-business']:[])];
 const row={id:practiceId(canonicalUrl),kind:'source_case',title,canonicalUrl,sourceId:source.id,industryId:industryIds[0],industryIds,
  taskIds:workspaceCase?['office']:taskRules.filter(([,rule])=>rule.test(text)).map(([id])=>id).slice(0,4),topicIds,task:summary,classificationNote:roles[type]+'；按内容归入'+matchNames+'。',sourceNature:practiceSourceNature(practice),limitations:'收录时仅核对公开索引和分类线索；详细方法、限制与效果请对照原文。',sourceExcerpt:body.slice(0,240),
  publishedAt,curatedAt:at,evidenceUrls:[canonicalUrl],published:true,practice};
 return validPracticeRecord(row)?row:null;
}

export function selectPracticeFeed(xml,source,now){
 if(typeof xml!=='string'||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error('Invalid practice feed');
 const rss=/<rss[\s>]/i.test(xml)&&/<\/rss\s*>\s*$/i.test(xml),atom=/<feed[\s>]/i.test(xml)&&/<\/feed\s*>\s*$/i.test(xml);
 if(!rss&&!atom)throw Error('Invalid practice feed');
 const items=xml.matchAll(rss?/<item(?:\s[^>]*?)?>([\s\S]*?)<\/item\s*>/gi:/<entry(?:\s[^>]*?)?>([\s\S]*?)<\/entry\s*>/gi);
 const seen=new Set(),rows=[],at=new Date(now).toISOString();
 let scanned=0;
 for(const [,entry]of items){
  if(scanned>=maxRows)break;scanned++;
  const atomLink=atom?[...entry.matchAll(/<link\b([^>]+)>/gi)].map(match=>match[1]).find(attrs=>!(/\brel\s*=\s*["'](?!alternate["'])/i.test(attrs))&&/\bhref\s*=/i.test(attrs))?.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1]:null;
  const canonicalUrl=candidateUrl(rss?xmlField(entry,'link'):xmlText(atomLink||''),source);
  if(!canonicalUrl||seen.has(practiceUrlKey(canonicalUrl)))continue;
  const sourceDate=xmlField(entry,'pubDate')||xmlField(entry,'published')||xmlField(entry,'dc:date');
  const publishedAt=originalDate(sourceDate,now);
  if(sourceDate&&!publishedAt)continue;
  const title=xmlField(entry,'title').slice(0,240),lead=xmlField(entry,'description')||xmlField(entry,'summary');
  const extended=lead.length<550?xmlField(entry,'content:encoded')||xmlField(entry,'content'):'';
  const description=[lead,extended.startsWith(lead)?extended.slice(lead.length):extended].filter(Boolean).join(' ');
  const author=(xmlField(entry,'dc:creator')||xmlField(entry,'name')||xmlField(entry,'author')).slice(0,140);
  const row=choosePractice({title,description,canonicalUrl,author,publishedAt},source,at);
  if(row){seen.add(practiceUrlKey(canonicalUrl));rows.push(row);}
 }
 if(!scanned)throw Error('Invalid practice feed: no entries');
 return {scanned,rows};
}

function validatorHeaders(response){
 return Object.fromEntries([['etag',response.etag],['lastModified',response.lastModified]].filter(([,value])=>typeof value==='string'&&value.length>0&&value.length<=350));
}
function carry(old,row){
 if(!old)return row;
 const preserved={...row,curatedAt:old.curatedAt};
 return practiceHash(old)===practiceHash(preserved)?old:row;
}
const sortKey=row=>row.publishedAt||row.curatedAt;
const byDate=(a,b)=>sortKey(b).localeCompare(sortKey(a))||a.id.localeCompare(b.id);
const titleKey=row=>row.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function consolidate(records,excludeUrls,seeds){
 const urlKeys=new Set(excludeUrls.map(practiceUrlKey)),titles=new Set(),counts=new Map(),merged=[];
 for(const row of [...seeds,...records.sort(byDate)]){
  const key=practiceUrlKey(row.canonicalUrl),title=titleKey(row);
  if(urlKeys.has(key)||title.length>=24&&titles.has(title))continue;
  if(row.practice.origin==='feed'&&row.industryIds.every(id=>(counts.get(row.sourceId+':'+id)||0)>=maxSourceIndustry))continue;
  urlKeys.add(key);if(title.length>=24)titles.add(title);
  for(const id of row.industryIds){const countKey=row.sourceId+':'+id;counts.set(countKey,(counts.get(countKey)||0)+1);}
  merged.push(row);
  if(merged.length>=1500)break;
 }
 return merged;
}

export async function refreshPractices({outputPath,configuration=practiceConfig,fetchImpl,now=Date.now,seedOnly=false,dryRun=false}){
 if(!outputPath)throw Error('Explicit content output path is required');
 validatePracticeConfig(configuration);
 const path=practiceIndexPath(outputPath);
 const refresh=async()=>{
  const before=readPracticeIndex(path);
  const time=now(),at=new Date(time).toISOString(),configured=new Set(configuration.feeds.map(f=>f.id)),oldRecords=new Map((before?.records||[]).map(row=>[row.id,row]));
  const oldSources=new Map((before?.sources||[]).filter(s=>configured.has(s.id)).map(s=>[s.id,s]));
  const records=new Map([...oldRecords].filter(([,row])=>row.practice.origin==='feed'&&configured.has(row.sourceId)));
  const seeds=configuration.seeds.map(seed=>editorialPractice(seed,at)).filter(row=>!row.publishedAt||originalDate(row.publishedAt,time)).map(row=>carry(oldRecords.get(row.id),row));
  const cachePeriod=Math.floor(time/practiceInterval);
  const sources=seedOnly?[]:configuration.feeds.filter(source=>{
   const old=oldSources.get(source.id);
   return !old||old.policyHash!==practiceHash({source,parserVersion})||Math.floor(Date.parse(old.lastAttemptAt)/practiceInterval)<cachePeriod;
  });
  const states=new Map(oldSources);
  for(let i=0;i<sources.length;i+=maxBatch){
   const batch=await Promise.all(sources.slice(i,i+maxBatch).map(async source=>{
    const old=oldSources.get(source.id),policyHash=practiceHash({source,parserVersion}),samePolicy=old?.policyHash===policyHash;
    const validators=samePolicy?old.validators:{},lastSuccessAt=old?.lastSuccessAt||null;
    const state={id:source.id,policyHash,lastAttemptAt:at,lastSuccessAt,status:lastSuccessAt?'stale':'unavailable',lastCheckOutcome:'fetch_error',validators,scanned:old?.scanned||0,qualified:old?.qualified||0};
    let response;
    try{response=await fetchSource({...source,format:'rss',maxResponseBytes:2*1024*1024},{fetchImpl,metadata:true,validators});}
    catch{return {state};}
    state.lastCheckOutcome='content_issue';
    if(response.notModified){
     if(!samePolicy||!Object.keys(validators).length||!lastSuccessAt)return {state};
     return {state:{...state,status:'ready',lastSuccessAt:at,lastCheckOutcome:'ready',validators:{...validators,...validatorHeaders(response)}}};
    }
    try{
     const result=selectPracticeFeed(response.body,source,time);
     return {state:{...state,status:'ready',lastSuccessAt:at,lastCheckOutcome:'ready',validators:validatorHeaders(response),scanned:result.scanned,qualified:result.rows.length},rows:result.rows};
    }catch{return {state};}
   }));
   for(const {state,rows=[]}of batch){
    states.set(state.id,state);
    for(const row of rows){
     const old=records.get(row.id);
     // Overlapping feeds keep the first configured/known provenance instead of oscillating between publishers.
     if(!old||old.sourceId===row.sourceId)records.set(row.id,carry(old,row));
    }
   }
  }
  const nextRecords=consolidate([...records.values()],configuration.excludeUrls,seeds),nextSources=[...states.values()];
  const changed=practiceHash(nextRecords)!==practiceHash(before?.records||[]);
  const next={schemaVersion:1,lastCheckedAt:sources.length||!before?at:before.lastCheckedAt,lastContentChangeAt:changed?at:before?.lastContentChangeAt||null,records:nextRecords,sources:nextSources};
  if(!dryRun&&(!before||changed||sources.length||practiceHash(nextSources)!==practiceHash(before.sources)))publishPracticeIndex(path,next);
  return {checked:sources.length,changed,records:nextRecords.length,seeded:nextRecords.filter(row=>row.practice.origin==='seed').length,lastCheckedAt:next.lastCheckedAt,sources:nextSources.map(({id,status,lastCheckOutcome,scanned,qualified})=>({id,status,lastCheckOutcome,scanned,qualified}))};
 };
 return dryRun?refresh():withContentJobLock(path,refresh,{timeoutMs:60000});
}
