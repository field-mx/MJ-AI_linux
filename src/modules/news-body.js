import {h,external} from './shared-ui.js';
import {newsImage} from './news-card.js';

// Typed editorial blocks only; source HTML and scripts are never inserted.
export function renderNewsBody(blocks){return Array.isArray(blocks)?blocks.map(block=>{
 if(!block||typeof block!=='object')return '';
 if(block.type==='heading')return `<h2>${h(block.text)}</h2>`;
 if(block.type==='paragraph')return `<p class="rd-prose">${h(block.text)}</p>`;
 if(block.type==='quote')return `<blockquote class="news-original-quote"><p>${h(block.text)}</p>${block.source?`<cite>${h(block.source)}</cite>`:''}</blockquote>`;
 if(block.type==='image'&&/^assets\/portal\/source-images\/[\w.-]+\.(?:svg|png|jpg|jpeg|webp)$/.test(block.cover?.src||''))return `${newsImage({displayTitle:block.caption,cover:block.cover},{detail:true})}${block.caption?`<p class="portal-muted">${h(block.caption)}</p>`:''}`;
 return '';
}).join(''):'';}
export function renderRelatedSource(related){return related?`<p>${external(related.url,related.label)}</p>`:'';}
