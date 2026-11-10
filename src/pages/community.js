import {link} from '../modules/shared-ui.js';
export async function renderCommunity(){
 return `<header class="learn-intro"><p class="portal-kicker">AI社区</p><h1>交流经验，也可以一起做事</h1><p>你可以在任务广场寻找协作机会。公开讨论区正在筹备，发帖和回复尚未开放。</p></header><div class="learn-resource-grid"><section class="learn-section"><h2>任务广场</h2><p>按行业、任务类型和预算查找需求，了解目标后联系发布者。也可以整理自己的想法，发布需求并沟通方案。</p><div class="portal-actions">${link('浏览任务广场',{view:'market'},'primary-button')}${link('整理我的需求',{view:'guide'},'secondary-button')}</div></section><section class="learn-section"><h2>AI社区 · 讨论与经验</h2><p>未来可在这里阅读经验、提出AI问题、发表文字或图文内容，并收到回复。</p><p class="section-note">讨论区筹备中。你现在可以先阅读应用资讯，或在任务会话中与对方沟通。</p>${link('先阅读应用与资讯',{view:'info'},'secondary-button')}</section></div>`;
}
