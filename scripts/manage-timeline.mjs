import {readFileSync} from 'node:fs';
import {isAbsolute} from 'node:path';
import {userInfo} from 'node:os';
import {validateContent,publishContentSnapshot} from '../server/storage/content-store.mjs';
import {withContentJobLock} from '../server/storage/content-job-lock.mjs';
import {timelineItems} from '../server/content/timeline.mjs';
import {reviewTimelineNews,correctTimelineMonth,shanghaiDay} from '../server/content/timeline-months.mjs';

const [action,path,id,input]=process.argv.slice(2);
if(!['review','correct'].includes(action)||!path||!isAbsolute(path)||!id||!input){
 console.error('用法：node scripts/manage-timeline.mjs review|correct /绝对路径/content-store.json 新闻ID|YYYY-MM 审核.json');
 process.exit(2);
}
try{
 const config=JSON.parse(readFileSync(new URL('../config/ai-timeline.json',import.meta.url)));
 const change=JSON.parse(readFileSync(input,'utf8'));
 const now=Date.now(),stamp=new Date(now).toISOString();
 await withContentJobLock(path,()=>{
  const snapshot=validateContent(JSON.parse(readFileSync(path,'utf8')));
  if(action==='review'&&change.eventDate>shanghaiDay(now))throw Error('不能审核未来的事件日期');
  const next=action==='review'?reviewTimelineNews(snapshot,id,change,now):
   correctTimelineMonth(snapshot,timelineItems(snapshot,config,now),{month:id,ids:change.ids,reason:change.reason,operator:userInfo().username},now);
  const refresh=action==='correct'?{...next.timelineRefresh,lastContentChangeAt:stamp}:next.timelineRefresh;
  publishContentSnapshot({...next,timelineRefresh:refresh,revision:snapshot.revision+1,generatedAt:stamp},{targetPath:path,expectedRevision:snapshot.revision});
 });
 console.log(action==='review'?'资讯审核已保存，待整点计算本月精选。':'归档及纠错记录已保存。');
}catch(error){console.error(error.message);process.exitCode=1;}
