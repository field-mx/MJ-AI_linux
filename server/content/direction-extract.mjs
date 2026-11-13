// Finite adapters for the eight verified official-page positions. No fetching or DOM dependency.
const VOID_TAGS = new Set(['area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr']);
const ENTITIES = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…',copy:'©',reg:'®',trade:'™',ensp:' ',emsp:' ',thinsp:' ',shy:''};
const headingTag = tag => /^h[1-6]$/.test(tag);
const fold = value => value.toLowerCase();
const DEFAULT_INTENT = ['mission','aim','goal','purpose','seek','develop','build','enable','inspire','to make','使命','愿景','目标','致力','专注','追求'];

function fail(code, message, proposal, sourceMetadata) {
  const error = new Error(message);
  error.code = code;
  if (proposal) error.proposalText = plainSourceText(proposal).slice(0,1500);
  if (sourceMetadata) error.sourceMetadata = sourceMetadata;
  throw error;
}

function decodeEntities(value) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (raw,key) => {
    if (key[0] !== '#') return ENTITIES[key.toLowerCase()] ?? raw;
    const number = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2),16) : Number(key.slice(1));
    return number > 0 && number <= 0x10ffff && !(number >= 0xd800 && number <= 0xdfff) ? String.fromCodePoint(number) : '';
  });
}

function withoutActiveContent(html) {
  return html.replace(/<!--[\s\S]*?(?:-->|$)/g,' ')
    .replace(/<(script|style)\b[^>]*>[\s\S]*?(?:<\/\1\s*>|$)/gi,' ');
}

export function plainSourceText(html) {
  if (typeof html !== 'string') fail('invalid_input','Expected HTML text');
  return decodeEntities(withoutActiveContent(html).replace(/<[^>]*>/g,' ')).replace(/\s+/g,' ').trim();
}

function attributes(text) {
  const result = {};
  for (const match of text.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
    const key = match[1].toLowerCase();
    if (Object.hasOwn(result,key)) fail('invalid_html','Duplicate HTML attribute');
    result[key] = decodeEntities(match[2] ?? match[3] ?? match[4]);
  }
  return result;
}

// Track only tag ranges/ancestry required by these adapters. Unclosed target ranges never match.
function scan(html) {
  const text = withoutActiveContent(html), nodes = [], stack = [];
  for (const match of text.matchAll(/<(\/?)([a-z][\w:-]*)\b((?:"[^"]*"|'[^']*'|[^'">])*)>/gi)) {
    const tag = match[2].toLowerCase();
    if (match[1]) {
      const index = stack.findLastIndex(node => node.tag === tag);
      if (index < 0) continue;
      const node = stack[index];
      node.closeStart = match.index;
      node.end = match.index + match[0].length;
      stack.length = index;
    } else {
      if (nodes.length>=50000 || stack.length>=256) fail('invalid_html','Page structure exceeds finite-adapter limits');
      const node = {tag,attrs:attributes(match[3]),start:match.index,openEnd:match.index+match[0].length,parent:stack.at(-1) || null};
      nodes.push(node);
      if (!VOID_TAGS.has(tag) && !/\/\s*$/.test(match[3])) stack.push(node);
    }
  }
  return {text,nodes};
}

const content = (page,node) => node?.end ? plainSourceText(page.text.slice(node.openEnd,node.closeStart)) : '';
const hasClass = (node,name) => (node.attrs.class || '').split(/\s+/).includes(name);
const inside = (node,parent) => parent.end && node.start >= parent.openEnd && node.start < parent.closeStart;
function nearestSection(node) {
  for (let parent=node.parent; parent; parent=parent.parent) if (parent.tag === 'section') return parent;
  return null;
}
function one(values, label) {
  if (!values.length) fail('statement_missing',`${label} missing`);
  if (values.length !== 1) fail('ambiguous_statement',`${label} is not unique`,values.join(' '));
  return values[0];
}
function metas(page,key) {
  return page.nodes.filter(node => node.tag === 'meta' && fold(node.attrs.property || node.attrs.name || '') === fold(key)).map(node => node.attrs.content ?? '');
}
// Exact static quotes may occur in visible character spans or in a verified description locator.
// Never read scripts, aria labels, arbitrary attributes or unrelated metadata to find a quote.
export function directionQuoteTexts(html,source) {
  if (typeof html!=='string' || html.length>5*1024*1024 || /<!ENTITY\b/i.test(html)) fail('invalid_input','Invalid direction quote HTML');
  const page=scan(html),texts=[plainSourceText(html),plainSourceText(page.text.replace(/<\/?span\b(?:"[^"]*"|'[^']*'|[^'">])*>/gi,''))];
  const key=source?.extractor?.metaKey;
  if(source?.verifiedLocator===true&&source.extractor?.kind==='meta-clause'&&['description','og:description'].includes(key)){
    const values=metas(page,key);if(values.length===1&&values[0].length<=3000)texts.push(plainSourceText(values[0]));
  }
  return [...new Set(texts.filter(Boolean))];
}
function requireString(value,label) {
  if (typeof value !== 'string' || !value.trim() || value.length > 300) fail('invalid_source',`Invalid ${label}`);
  return value;
}

function statement(page,extractor) {
  switch (extractor.kind) {
    case 'mission-paragraph': {
      const label = requireString(extractor.heading ?? 'Our mission','heading');
      const headings = page.nodes.filter(node => headingTag(node.tag) && fold(content(page,node)) === fold(label));
      if (headings.length > 1) fail('ambiguous_statement','Mission heading is not unique');
      if (!headings.length) fail('statement_missing','Mission heading missing');
      const heading = headings[0], section = nearestSection(heading);
      if (!section?.end || !heading.end) fail('statement_missing','Mission section is incomplete');
      const next = page.nodes.find(node => node.start >= heading.end && inside(node,section) && (node.tag === 'p' || headingTag(node.tag)));
      if (!next || next.tag !== 'p' || !next.end || next.end > section.closeStart || nearestSection(next)!==section) fail('statement_missing','Adjacent mission paragraph missing');
      if (page.nodes.some(node=>node.tag==='section'&&node.start>=heading.end&&node.start<next.start)) fail('statement_missing','Mission paragraph crosses a section');
      // Wrappers/whitespace are allowed; unrelated prose between the heading and paragraph is not.
      if (plainSourceText(page.text.slice(heading.end,next.start))) fail('statement_missing','Mission paragraph is not adjacent');
      return content(page,next);
    }
    case 'h1':
      return one(page.nodes.filter(node => node.tag === 'h1').map(node => content(page,node)),'Main heading');
    case 'mission-card': {
      const label = requireString(extractor.label ?? 'Mission','card label');
      const valueClass = requireString(extractor.valueClass ?? 'card-cultural-content-p1','card value class');
      const labelClass = requireString(extractor.labelClass ?? 'card-cultural-content-title','card label class');
      const labels = page.nodes.filter(node => hasClass(node,labelClass) && fold(content(page,node)) === fold(label));
      if (labels.length !== 1) fail(labels.length ? 'ambiguous_statement' : 'statement_missing','Mission card label is not unique');
      return one(page.nodes.filter(node => hasClass(node,valueClass) && node.parent === labels[0].parent && node.end).map(node => content(page,node)),'Mission card value');
    }
    case 'meta-clause': {
      const key = requireString(extractor.metaKey,'meta key');
      let value = one(metas(page,key).map(plainSourceText),'Direction meta');
      if (extractor.startMarker !== undefined) {
        const marker = requireString(extractor.startMarker,'start marker'), indexes = [];
        for (let at=fold(value).indexOf(fold(marker)); at>=0; at=fold(value).indexOf(fold(marker),at+marker.length)) indexes.push(at);
        if (indexes.length !== 1) fail(indexes.length ? 'ambiguous_statement' : 'statement_missing','Direction clause marker is not unique',value);
        value = value.slice(indexes[0]);
      }
      if (extractor.delimiters !== undefined) {
        if (!Array.isArray(extractor.delimiters) || !extractor.delimiters.length || extractor.delimiters.length>8 || extractor.delimiters.some(x=>typeof x!=='string'||!x.length||x.length>8)) fail('invalid_source','Invalid clause delimiters');
        const cuts = extractor.delimiters.map(delimiter => value.indexOf(delimiter)).filter(index => index>=0);
        if (cuts.length) value = value.slice(0,Math.min(...cuts));
      }
      if (extractor.firstSentence !== undefined && typeof extractor.firstSentence !== 'boolean') fail('invalid_source','Invalid sentence option');
      if (extractor.firstSentence) {
        const stop = /[。！？]|[.!?](?=\s|$)/.exec(value);
        if (stop) value = value.slice(0,stop.index+1);
      }
      return value.trim();
    }
    case 'labelled-spans': {
      const labels = extractor.labels;
      if (!Array.isArray(labels) || !labels.length || labels.length>2 || labels.some(label=>typeof label!=='string'||!label.trim()) || new Set(labels.map(fold)).size !== labels.length) fail('invalid_source','Expected one or two distinct span labels');
      return labels.map(label => {
        requireString(label,'span label');
        return one(page.nodes.filter(node => node.tag==='span' && node.end && !page.nodes.some(child=>child.tag==='span'&&inside(child,node))).map(node => content(page,node)).filter(text => text.startsWith(label)),`Label ${label}`);
      }).join('\n');
    }
    case 'mission-section': {
      const id = requireString(extractor.id ?? 'mission','section id'), tag = extractor.headingTag ?? 'h2';
      if (!headingTag(tag)) fail('invalid_source','Invalid section heading tag');
      const sections = page.nodes.filter(node => node.tag==='section' && node.attrs.id===id);
      if (sections.length !== 1) fail(sections.length ? 'ambiguous_statement' : 'statement_missing','Mission section is not unique');
      if (!sections[0].end) fail('statement_missing','Mission section is incomplete');
      return one(page.nodes.filter(node => node.tag===tag && node.end && inside(node,sections[0]) && nearestSection(node)===sections[0]).map(node=>content(page,node)),'Mission section heading');
    }
    default:
      fail('unverified_locator','Unsupported direction locator');
  }
}

function parseDate(value,at) {
  // Accept explicit ISO dates/times only; Date.parse alone accepts accidental prose and rollover dates.
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d{1,3})?)?(?:Z|[+-](\d{2}):(\d{2})))?$/.exec(value);
  const ms = Date.parse(value), year=Number(match?.[1]), month=Number(match?.[2]), day=Number(match?.[3]);
  if (!match || !Number.isFinite(ms) || month<1 || month>12 || day<1 || day>new Date(Date.UTC(year,month,0)).getUTCDate() || Number(match[4]||0)>23 || Number(match[5]||0)>59 || Number(match[6]||0)>59 || Number(match[7]||0)>23 || Number(match[8]||0)>59 || ms>at+300000) fail('invalid_date','Invalid or future source date');
  return new Date(ms).toISOString();
}
function sourceDate(page,keys,at) {
  const values = keys.flatMap(key => metas(page,key));
  if (!values.length) return null;
  const dates = values.map(value=>parseDate(value,at));
  if (new Set(dates).size !== 1) fail('invalid_date','Conflicting source dates');
  return dates[0];
}

export function extractDirectionStatement(html,source,checkedAt) {
  if (typeof html !== 'string' || html.length>5*1024*1024 || /<!ENTITY\b/i.test(html)) fail('invalid_input','Invalid direction HTML');
  if (!source || typeof source!=='object' || Array.isArray(source) || !Array.isArray(source.requiredText) || !source.requiredText.length || source.requiredText.some(t=>typeof t!=='string'||!t.trim()||t.length>300)) fail('invalid_source','Missing stable identity markers');
  const text = fold(plainSourceText(html));
  if (!source.requiredText.every(marker => text.includes(fold(marker)))) fail('identity_mismatch','Official page identity did not match');
  if (source.verifiedLocator !== true) fail('unverified_locator','No verified official-page locator');
  if (!source.extractor || typeof source.extractor!=='object' || Array.isArray(source.extractor)) fail('unverified_locator','Direction locator missing');
  if (source.semanticMarkers!==undefined && (!Array.isArray(source.semanticMarkers) || !source.semanticMarkers.length || source.semanticMarkers.some(t=>typeof t!=='string'||!t.trim()||t.length>300))) fail('invalid_source','Invalid semantic markers');
  if (typeof checkedAt!=='string') fail('invalid_date','Missing check timestamp');
  const at = Date.parse(checkedAt);
  if (!Number.isFinite(at)) fail('invalid_date','Invalid check timestamp');
  parseDate(checkedAt,Infinity);
  const page = scan(html);
  const sourcePublishedAt = sourceDate(page,['article:published_time','datepublished','published_time'],at);
  const sourceUpdatedAt = sourceDate(page,['article:modified_time','datemodified','last-modified'],at);
  if (sourcePublishedAt && sourceUpdatedAt && sourceUpdatedAt<sourcePublishedAt) fail('invalid_date','Source update precedes publication');
  const result = statement(page,source.extractor);
  if (!result || result.length<12 || result.length>1500) fail('unrecognized_statement','Direction text has invalid length',result);
  const documentTitles = page.nodes.filter(node=>node.tag==='title'&&node.end).map(node=>content(page,node));
  if (documentTitles.length>1) fail('ambiguous_statement','Document title is not unique',result);
  const ogTitles = metas(page,'og:title').map(plainSourceText);
  if (ogTitles.length>1) fail('ambiguous_statement','Social title is not unique',result);
  const generic = value => /^(?:company|about|about us|home|homepage|official website)$/i.test(value || '');
  const sourceTitle = ogTitles[0] && !generic(ogTitles[0]) ? ogTitles[0] : documentTitles[0];
  if (!sourceTitle || sourceTitle.length>300 || generic(sourceTitle)) fail('statement_missing','Specific official page title missing',result);
  if (!(source.semanticMarkers || DEFAULT_INTENT).some(marker => fold(result).includes(fold(marker)))) fail('unrecognized_statement','Direction intent is not recognized',result,{sourceTitle,sourcePublishedAt,sourceUpdatedAt});
  return {text:result,sourceTitle,sourcePublishedAt,sourceUpdatedAt};
}
