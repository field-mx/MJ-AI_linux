export const WORK_MODEL_LIMIT=10;
export const LEGACY_DEFAULT_USED_MODELS=Object.freeze([
 Object.freeze({company:'OpenAI',model:'GPT-6.2 Astra'})
]);

const companyAliases=new Map();
function group(company,label,logo,models,aliases=[]){
 const entry=Object.freeze({company,label,logoUrl:'/assets/portal/logos/'+logo+'.svg',models:Object.freeze(models)});
 for(const key of [company,label,...aliases])companyAliases.set(key.toLowerCase(),entry);
 return entry;
}

export const WORK_MODEL_CATALOG=Object.freeze([
 group('OpenAI','OpenAI','openai',['GPT-6.2 Astra','GPT-5','o3','GPT-4.1','GPT-4o']),
 group('Anthropic','Anthropic','anthropic',['Claude 4.5 Sonnet','Claude 4 Opus','Claude 3.7 Sonnet']),
 group('Google','Google','google',['Gemini 2.5 Pro','Gemini 2.5 Flash']),
 group('DeepSeek','DeepSeek','deepseek',['DeepSeek-R1','DeepSeek-V3']),
 group('Alibaba','通义千问 / Alibaba','qwen',['Qwen3-Max','Qwen-QwQ','Qwen2.5-Coder'],['通义千问','Qwen','阿里巴巴']),
 group('Z AI','智谱 / Z AI','zai',['GLM-4.5','GLM-4-Plus'],['智谱','ZAI','Z.AI']),
 group('Kimi','Kimi / Moonshot','kimi',['Kimi K2','Kimi k1.5'],['Moonshot','月之暗面']),
 group('MiniMax','MiniMax','minimax',['MiniMax-M1','MiniMax-Text-01']),
 group('ByteDance','豆包 / ByteDance','bytedance',['Doubao-1.5-Pro','Doubao-Seed-Thinking'],['豆包','字节跳动','Doubao']),
 group('xAI','xAI','xai',['Grok-3']),
 group('Meta','Meta','meta',['Llama-4-Maverick','Llama-4-Scout']),
 group('Local','本地算法 / 其他','local',[],['本地算法','其他'])
]);

function cleanName(value,max){
 if(typeof value!=='string')return '';
 const name=value.trim();
 return name.length<=max&&!/[\u0000-\u001f\u007f-\u009f]/u.test(name)?name:'';
}

// Readers can discard unusable rows. A write must reject the entire invalid selection.
export function normalizeUsedModels(input,{strict=false}={}){
 if(!Array.isArray(input))return [];
 const models=[],seen=new Set(),companies=new Map();
 for(const item of input){
  const raw=cleanName(item?.company,40);
  const model=cleanName(item?.model,80);
  if(!raw||!model||Array.isArray(item)){
   if(strict)return [];
   continue;
  }
  const company=companyAliases.get(raw.toLowerCase())?.company||raw;
  const key=company.toLowerCase();
  if(!companies.has(key))companies.set(key,company);
  const pair=key+'\0'+model.toLowerCase();
  if(seen.has(pair))continue;
  if(models.length===WORK_MODEL_LIMIT){
   if(strict)return [];
   break;
  }
  seen.add(pair);
  models.push({company:companies.get(key),model});
 }
 return models;
}

export function uniqueModelCompanies(usedModels){
 const companies=new Map();
 for(const {company} of normalizeUsedModels(usedModels)){
  if(companies.has(company))continue;
  const entry=companyAliases.get(company.toLowerCase());
  companies.set(company,{company,label:entry?.label||company,logoUrl:entry?.logoUrl||companyAliases.get('local').logoUrl});
 }
 return [...companies.values()];
}
