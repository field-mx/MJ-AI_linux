// Place names near true coordinates. Only labels move; dots and company lines never do.
const advance=c=>/[\u2e80-\uffff]/u.test(c)?12.5:/[MW@%]/.test(c)?10:/[ilI.,'(): ]/.test(c)?3.8:7;
const measure=text=>[...text].reduce((n,c)=>n+advance(c),0);
function wrap(text,maxWidth,measure){
 const lines=[];let line='';
 for(const word of String(text).trim().split(/\s+/)){
  if(line&&measure(line+' '+word)>maxWidth){lines.push(line);line='';}
  for(const c of word){if(measure(line+c)>maxWidth){lines.push(line);line='';}line+=c;}
  line+=' ';
 }
 if(line.trim())lines.push(line.trim());return lines.map(s=>s.trim());
}
const area=(a,b,gap=4)=>Math.max(0,Math.min(a.left+a.width+gap,b.left+b.width+gap)-Math.max(a.left,b.left))*Math.max(0,Math.min(a.top+a.height+gap,b.top+b.height+gap)-Math.max(a.top,b.top));
export function layoutPointLabels(points,bounds,{maxLabels,maxWidth=205,measureText=measure,obstacles=points}={}){
 const placed=[],labels=new Map();
 for(const p of points){
  if(placed.length===maxLabels)break;
  const lines=wrap(p.sourceModelName||p.modelId||'未命名模型',maxWidth,measureText),width=Math.max(...lines.map(measureText),1),height=lines.length*15;
  const gap=(p.radius||5)+6,candidates=[];
  for(const dy of [0,-20,20,-40,40,-60,60,-85,85,-110,110,-140,140,-175,175]){
   for(const dx of [gap,-width-gap,-width/2]){
    const left=Math.max(bounds.left,Math.min(bounds.right-width,p.px+dx));
    const top=Math.max(bounds.top,Math.min(bounds.bottom-height,p.py-height/2+dy));
    const box={left,top,width,height,lines};
    const nearX=Math.max(left,Math.min(left+width,p.px)),nearY=Math.max(top,Math.min(top+height,p.py));
    const distance=Math.hypot(nearX-p.px,nearY-p.py);
    let score=distance+Math.abs(dy)*.15;
    const labelOverlap=placed.reduce((sum,other)=>sum+area(box,other),0);
    const pointOverlap=obstacles.reduce((sum,dot)=>sum+area(box,{left:dot.px-(dot.radius||5)-2,top:dot.py-(dot.radius||5)-2,width:2*(dot.radius||5)+4,height:2*(dot.radius||5)+4},1),0);
    if(maxLabels!==undefined&&(labelOverlap||pointOverlap||distance>56))continue;
    score+=labelOverlap*40+pointOverlap*12;
    candidates.push({...box,score,guideX:nearX,guideY:nearY});
   }
  }
  if(candidates.length){const best=candidates.reduce((a,b)=>a.score<=b.score?a:b);placed.push(best);labels.set(p.modelId,best);}
 }
 return labels;
}
