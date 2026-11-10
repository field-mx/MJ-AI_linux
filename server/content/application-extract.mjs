import {createHash} from 'node:crypto';

const VOID=new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const OMIT=new Set(['nav','aside','footer','header','button','form','svg']);
const NAMED={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…',micro:'µ',times:'×'};
const bad=(code,message)=>{throw Object.assign(new Error(message),{code});};
const string=value=>typeof value==='string'&&value.trim().length>0;
const hasClass=(node,value)=>(node.attrs.class||'').split(/\s+/).includes(value);
const excluded=node=>OMIT.has(node.tag)||hasClass(node,'not-prose')||['comments','discussion','community-comments'].includes(node.attrs.id);

function decode(value){return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi,(raw,key)=>{
 if(key[0]!=='#')return NAMED[key.toLowerCase()]??raw;
 const n=key[1].toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
 return n>0&&n<=0x10ffff&&!(n>=0xd800&&n<=0xdfff)?String.fromCodePoint(n):'';
});}
function plain(value){return decode(value.replace(/<!--[\s\S]*?(?:-->|$)/g,' ').replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ').replace(/<\/?(?:span|a|em|strong|b|i|code)\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi,'').replace(/<(?:"[^"]*"|'[^']*'|[^'">])*>/g,' ')).replace(/\s+/g,' ').trim();}
function attrs(value){const out={};for(const m of value.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)){const key=m[1].toLowerCase();if(Object.hasOwn(out,key))bad('unrecognized_format','Duplicate HTML attribute');out[key]=decode(m[2]??m[3]??m[4]);}return out;}
function https(value){
 if(!string(value))bad('identity_mismatch','Missing canonical source URL');
 let url;try{url=new URL(value);}catch{bad('identity_mismatch','Invalid canonical source URL');}
 if(url.protocol!=='https:'||url.username||url.password||url.hash||url.port&&url.port!=='443')bad('identity_mismatch','Unsafe canonical source URL');
 return url.href;
}
function date(value,at){
 if(value===undefined||value===null)return null;
 if(typeof value!=='string')bad('invalid_date','Invalid source date type');
 const m=/^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2})))?$/.exec(value),ms=Date.parse(value);
 if(!m||!Number.isFinite(ms)||+m[2]<1||+m[2]>12||+m[3]<1||+m[3]>new Date(Date.UTC(+m[1],+m[2],0)).getUTCDate()||+(m[4]||0)>23||+(m[5]||0)>59||+(m[6]||0)>59||+(m[7]||0)>23||+(m[8]||0)>59||ms>at+300000)bad('invalid_date','Invalid or future source date');
 return new Date(ms).toISOString();
}

// This scanner tracks only known HF containers, headings and explicit metadata. It executes nothing.
function scan(html){
 const jsonld=[],clean=html.replace(/<!--[\s\S]*?(?:-->|$)/g,' ').replace(/<(script|style)\b((?:"[^"]*"|'[^']*'|[^'">])*)>([\s\S]*?)(?:<\/\1\s*>|$)/gi,(_raw,tag,attributes,body)=>{
  if(tag.toLowerCase()==='script'&&attrs(attributes).type?.toLowerCase()==='application/ld+json')jsonld.push(body);
  return ' ';
 });
 const nodes=[],stack=[];
 for(const m of clean.matchAll(/<(\/?)([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)){
  const tag=m[2].toLowerCase();
  if(m[1]){const index=stack.findLastIndex(n=>n.tag===tag);if(index<0)continue;const n=stack[index];n.closeStart=m.index;n.end=m.index+m[0].length;stack.length=index;}
  else{if(nodes.length>=50000||stack.length>=256)bad('unrecognized_format','Page exceeds bounded parser structure');const n={tag,attrs:attrs(m[3]),start:m.index,openEnd:m.index+m[0].length,parent:stack.at(-1)||null};nodes.push(n);if(!VOID.has(tag)&&!/\/\s*$/.test(m[3]))stack.push(n);}
 }
 return{html:clean,nodes,jsonld};
}
const within=(node,parent)=>Boolean(parent.end&&node.start>=parent.openEnd&&node.start<parent.closeStart);
function omitted(node,container,allowHeader=false){for(let n=node;n&&n!==container;n=n.parent)if(excluded(n)&&!(allowHeader&&n.tag==='header'))return true;return false;}
function textRange(page,start,end){
 const ranges=page.nodes.filter(n=>n.end&&n.start>=start&&n.end<=end&&excluded(n)).sort((a,b)=>a.start-b.start),parts=[];let cursor=start;
 for(const n of ranges){if(n.start<cursor)continue;parts.push(page.html.slice(cursor,n.start),' ');cursor=n.end;}
 parts.push(page.html.slice(cursor,end));return plain(parts.join(''));
}
const nodeText=(page,node)=>node.end?textRange(page,node.openEnd,node.closeStart):'';
function one(values,message){if(values.length!==1)bad('unrecognized_format',message);return values[0];}
function postingObjects(text){let root;try{root=JSON.parse(text);}catch{bad('unrecognized_format','Invalid structured article JSON');}const result=[];let visited=0;
 function walk(value,depth=0){if(depth>8||++visited>1000)bad('unrecognized_format','Structured article exceeds bounds');if(Array.isArray(value)){for(const v of value)walk(v,depth+1);}else if(value&&typeof value==='object'){if(value['@type']==='SocialMediaPosting'||Array.isArray(value['@type'])&&value['@type'].includes('SocialMediaPosting'))result.push(value);if(value['@graph'])walk(value['@graph'],depth+1);}}
 walk(root);return result;
}
function structuredDates(page,canonical,at){
 const objects=page.jsonld.flatMap(postingObjects),bound=objects.filter(o=>o.url===canonical||o['@id']===canonical);
 if(!bound.length)bad('identity_mismatch','No URL-bound article metadata');
 const metadata=one(bound,'Article metadata is not unique');
 if(metadata.url!==canonical||metadata['@id']!==canonical)bad('identity_mismatch','Article metadata URL mismatch');
 if(metadata.mainEntityOfPage!==undefined){const value=typeof metadata.mainEntityOfPage==='object'?metadata.mainEntityOfPage?.['@id']:metadata.mainEntityOfPage;if(value!==canonical)bad('identity_mismatch','Article page identity mismatch');}
 const publishedAt=date(metadata.datePublished,at),sourceUpdatedAt=date(metadata.dateModified,at);
 if(publishedAt&&sourceUpdatedAt&&sourceUpdatedAt<publishedAt)bad('invalid_date','Source update predates publication');
 return{metadata,publishedAt,sourceUpdatedAt};
}

export function parseApplicationSource(html,source,checkedAt){
 if(typeof html!=='string'||Buffer.byteLength(html)>5*1024*1024||/<!ENTITY\b/i.test(html))bad('unrecognized_format','Invalid application HTML');
 if(!source||typeof source!=='object'||Array.isArray(source)||!['hf-blog','hf-model-card'].includes(source.format)||source.verifiedLocator!==true)bad('unrecognized_format','Unverified application locator');
 const canonical=https(source.endpoint);if(source.canonicalUrl!==undefined&&https(source.canonicalUrl)!==canonical)bad('identity_mismatch','Configured canonical URL mismatch');
 if(!Array.isArray(source.requiredText)||!source.requiredText.length||source.requiredText.some(t=>!string(t)||t.length>200)||!Array.isArray(source.titleIncludes)||!source.titleIncludes.length||source.titleIncludes.some(t=>!string(t)||t.length>200))bad('unrecognized_format','Invalid identity terms');
 if(!Array.isArray(source.sections)||!source.sections.length||source.sections.length>8||source.sections.some(s=>!s||![2,3].includes(s.level)||!string(s.heading)||s.heading.length>200))bad('unrecognized_format','Invalid bounded sections');
 if(new Set(source.sections.map(s=>`${s.level}:${s.heading}`)).size!==source.sections.length)bad('unrecognized_format','Duplicate configured section');
 if(typeof checkedAt!=='string')bad('invalid_date','Check timestamp missing');date(checkedAt,Infinity);const at=Date.parse(checkedAt),page=scan(html);
 // Dates are validated before content/heading failures can hide invalid source metadata.
 const article=source.format==='hf-blog'?structuredDates(page,canonical,at):{publishedAt:null,sourceUpdatedAt:null};
 const canonicals=page.nodes.filter(n=>n.tag==='link'&&(n.attrs.rel||'').toLowerCase().split(/\s+/).includes('canonical'));
 if(canonicals.length!==1||https(canonicals[0].attrs.href)!==canonical)bad('identity_mismatch','Actual page canonical URL mismatch');
 const ogURLs=page.nodes.filter(n=>n.tag==='meta'&&(n.attrs.property||n.attrs.name||'').toLowerCase()==='og:url');
 if(ogURLs.length>1||ogURLs.length===1&&https(ogURLs[0].attrs.content)!==canonical)bad('identity_mismatch','Actual page social URL mismatch');
 const visible=plain(page.html).toLowerCase();if(!source.requiredText.every(t=>visible.includes(t.toLowerCase())))bad('identity_mismatch','Source identity terms changed');
 const bodyClass=source.format==='hf-blog'?'blog-content':'model-card-content',container=one(page.nodes.filter(n=>n.tag==='div'&&hasClass(n,bodyClass)),'Application body container is not unique');
 if(!container.end)bad('unrecognized_format','Application body container is incomplete');
 let sourceTitle;
 if(source.format==='hf-blog'){
  const heading=one(page.nodes.filter(n=>n.tag==='h1'&&within(n,container)&&!omitted(n,container,true)),'Article h1 is not unique');sourceTitle=nodeText(page,heading);
  if(typeof article.metadata.headline!=='string'||!sourceTitle||plain(article.metadata.headline)!==sourceTitle)bad('identity_mismatch','Article headline/h1 mismatch');
 }else{
  if(!string(source.repositoryId)||source.repositoryId.length>200||canonical!==`https://huggingface.co/${source.repositoryId}`)bad('identity_mismatch','Repository identity mismatch');
  const title=nodeText(page,one(page.nodes.filter(n=>n.tag==='title'),'Repository document title is not unique'));sourceTitle=title.split(/\s+·\s+/)[0].trim();
  const h1=one(page.nodes.filter(n=>n.tag==='h1'),'Repository h1 is not unique');
  if(sourceTitle!==source.repositoryId||!nodeText(page,h1).replace(/\s+/g,'').includes(source.repositoryId))bad('identity_mismatch','Actual repository title/h1 mismatch');
 }
 if(sourceTitle.length<3||sourceTitle.length>300||!source.titleIncludes.every(t=>sourceTitle.toLowerCase().includes(t.toLowerCase())))bad('identity_mismatch','Source title terms changed');
 const headings=page.nodes.filter(n=>/^h[1-6]$/.test(n.tag)&&within(n,container)&&!omitted(n,container)),selected=[];
 if(headings.some(n=>!n.end))bad('unrecognized_format','Article contains an incomplete heading');
 for(const selector of source.sections){
  const heading=one(headings.filter(n=>n.tag===`h${selector.level}`&&nodeText(page,n)===selector.heading),'Selected section is missing or ambiguous');
  if(!heading.end)bad('unrecognized_format','Selected heading is incomplete');
  const end=headings.find(n=>n.start>heading.start&&Number(n.tag[1])<=selector.level)?.start??container.closeStart;
  const text=textRange(page,heading.end,end);
  if(text.length<12||text.length>60000)bad('unrecognized_format','Selected source section is empty or outside bounds');
  if(selected.some(s=>heading.start<s.end&&end>s.start))bad('unrecognized_format','Selected source sections overlap');
  selected.push({heading:nodeText(page,heading),text,start:heading.start,end});
 }
 const sections=selected.map(({heading,text})=>({heading,text})),sourceTextHash=createHash('sha256').update(JSON.stringify({sourceTitle,sections})).digest('hex');
 const sourceExcerpt=sections.map(s=>`${s.heading}\n${s.text}`).join('\n\n').slice(0,1500);
 return{sourceTitle,sourceExcerpt,sourceTextHash,publishedAt:article.publishedAt,sourceUpdatedAt:article.sourceUpdatedAt};
}
