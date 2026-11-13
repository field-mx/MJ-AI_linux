import {h,link} from './shared-ui.js';
import {newsImage} from './news-card.js';

// Editorial selections from the user's reference; dates belong to the linked publications.
const stories=[
 {id:'life',name:'AI与日常生活',title:'AI微短剧走向大众：前8个月上线作品中AI剧超九成',summary:'据广电总局在国新办发布会披露，2026年前8个月全国上线微短剧43万部，其中AI剧超九成。AI正在改变短剧的制作方式，也走进大众的日常娱乐。',source:'新华社',publishedAt:'2026-09-17',url:'https://www.xinhuanet.com/20260917/a2690f59ff0649f18b57b02c9cb54b0c/c.html'},
 {id:'industry',name:'政策与产业',title:'国务院部署“人工智能+”行动，AI如何走进千行百业？',summary:'《关于深入实施“人工智能+”行动的意见》围绕科技、产业、消费、民生、治理和全球合作六大领域部署行动，推动AI从技术探索走向实际应用。',source:'中国政府网',publishedAt:'2025-08-26',url:'https://www.gov.cn/zhengce/content/202508/content_7037861.htm',related:{url:'https://www.ndrc.gov.cn/xxgk/jd/jd/202508/t20250826_1400058.html',label:'发改委官方解读'}},
 {id:'research',name:'学术与研究',title:'OpenAI公开700多份数学研究手稿，AI如何改变科研？',summary:'2026年10月6日，OpenAI公开了一批由AI生成的数学研究手稿，引发学界讨论。这些预印本仍需研究者审阅和验证，公开数量不等于已被独立验证的数学成果数量。',source:'Nature',publishedAt:'2026-10-07',url:'https://www.nature.com/articles/d41586-026-03196-8',related:{url:'https://openai.com/zh-Hans-CN/index/sharing-ai-progress-in-mathematics/',label:'OpenAI原始公告'}}
];

const root='assets/portal/source-images/';
const images={
 life:{src:root+'learn-life-editorial.svg',width:960,height:600,alt:'短剧分镜与创作栏目封面',kind:'editorial_cover',owned:true,credit:'觅解 AI 自制栏目封面，非原报道配图'},
 industry:{src:root+'learn-ai-policy.jpg',width:1000,height:4625,alt:'国家发展改革委人工智能+行动意见官方图解节选',kind:'source_image',credit:'来源：国家发展和改革委员会高技术司 · 图解节选',sourceUrl:'https://www.ndrc.gov.cn/xxgk/jd/zctj/202508/t20250826_1400057.html',noticePath:root+'learn-policy-source.txt'},
 research:{src:root+'learn-math-overview.png',width:893,height:1263,alt:'OpenAI数学研究目录原PDF第1页预览',kind:'project_image',credit:'OpenAI · 数学研究目录第1页（非Nature报道配图）',sourceUrl:'https://github.com/openai/math/blob/main/overview.pdf',license:'Apache-2.0',licenseUrl:'https://github.com/openai/math/blob/main/LICENSE',noticePath:root+'learn-math-apache-2.0.txt',rendered:true}
};
const body={
 life:[{type:'heading',text:'AI走进日常娱乐'}, {type:'paragraph',text:'这条新华社短讯引用广电总局在国新办发布会披露的数据。统计范围是2026年前8个月全国上线的微短剧，不是全部影视作品，也不是AI短剧独立观众数。'}, {type:'quote',text:'其中AI剧超九成',source:'新华社原文摘句'}, {type:'paragraph',text:'从剧本、分镜到视频素材，AI带来了新的创作工具。作品数量的增长与内容质量、观众接受程度是不同的问题，仍需分别观察。'}],
 industry:[{type:'heading',text:'从技术探索走向实际应用'}, {type:'paragraph',text:'国务院意见部署科技、产业、消费、民生、治理与全球合作六大领域行动。除了模型本身，还涉及数据、算力、应用、开源、人才等基础支撑。'}, {type:'quote',text:'深入实施“人工智能+”行动',source:'政策原文摘句'}, {type:'paragraph',text:'配图为官方图解节选。完整政策与发改委问答提供各项部署的具体背景，政策目标不等于每项能力已经实现。'}],
 research:[{type:'heading',text:'公开手稿，让研究者继续审阅'}, {type:'paragraph',text:'Nature于2026年10月7日报道了这次批量公开。OpenAI前一天发布原始公告，将手稿和部分证明材料放到公开仓库，供数学界理解、检验与继续研究。'}, {type:'quote',text:'more than 700 mathematical preprints',source:'Nature原文摘句'}, {type:'paragraph',text:'配图来自官方仓库的研究目录首页。预印本、形式化证明和独立学术审阅是不同环节，不能把公开数量直接当作已验证的成果数。'}]
};
export function selectedArticle(id){const entry=stories.find(s=>'learn-selection-'+s.id===id);return entry?{id,displayTitle:entry.title,summary:entry.summary,sourceName:entry.source,publishedAt:entry.publishedAt,canonicalUrl:entry.url,category:entry.name,cover:images[entry.id],body:body[entry.id],related:entry.related,localSelection:true}:null;}
export function renderPresentStories(){return `<section class="learn-now-stories" aria-label="三则不同主题的AI精选资料">${stories.map(item=>{const target={view:'article',id:'learn-selection-'+item.id,returnTo:'learn-present'},article=selectedArticle(target.id),cover=newsImage(article);return `<section class="learn-story" data-learn-story="${h(item.id)}"><p class="learn-story-topic">${h(item.name)}</p><article>${cover?`<a class="learn-story-cover" data-route href="?view=article&amp;id=${h(article.id)}&amp;returnTo=learn-present" aria-label="阅读：${h(item.title)}">${cover}</a>`:''}<h2>${link(item.title,target)}</h2><p>${h(item.summary)}</p><footer><span>${h(item.source)} · <time datetime="${h(item.publishedAt)}">${h(item.publishedAt)}</time></span></footer></article></section>`;}).join('')}</section>`;}
