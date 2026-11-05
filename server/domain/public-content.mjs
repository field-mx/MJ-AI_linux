import {autoClassification} from './content-taxonomy.mjs';
import {canonicalSource} from '../storage/publication-store.mjs';
const privateStates=new Set(['draft','review','approved','rejected','withdrawn']);
export function createPublicContent(store){
  let imported=Boolean(store.get('meta','legacyImported'));
  function news(raw){
    try{return store.tx(()=>{
      const rows=[],candidates=[];
      for(const item of raw.news){
        let identity;
        try{
          if(typeof item.id!=='string'||!item.id||!canonicalSource(item.canonicalUrl))throw Object.assign(Error('无效资讯身份'),{status:400});
          identity=store.identity('news',item.id,item.canonicalUrl);
        }catch(error){
          if(![400,409].includes(error.status)&&!(error instanceof TypeError))throw error;
          store.put('quarantine',String(item.id||'missing'),{id:item.id||null,sourceId:item.sourceId||null,error:'来源身份无效或冲突',at:new Date().toISOString()});continue;
        }
        let state=store.get('publication',identity.contentId);
        if(!state){state={id:identity.contentId,status:item.published===false?'withdrawn':privateStates.has(item.status)?item.status:'published',origin:imported?'ingest':'legacy_import',revision:0};store.put('publication',identity.contentId,state);}
        if(item.published===false&&state.origin!=='editorial'&&state.status!=='withdrawn'){state={...state,status:'withdrawn',revision:state.revision+1};store.put('publication',identity.contentId,state);}
        if(privateStates.has(item.status)&&state.origin!=='editorial'&&state.status!=='withdrawn'){
          state={...state,status:item.status,revision:state.revision+1};store.put('publication',identity.contentId,state);
        }
        candidates.push({item,identity});
      }
      const seen=new Set();
      for(const {item,identity} of candidates){
        const state=store.get('publication',identity.contentId);
        if(state.status!=='published'||seen.has(identity.contentId))continue;
        seen.add(identity.contentId);
        const classification=store.get('classification',identity.contentId);
        const selected=state.publishedBody||item;
        rows.push({...selected,id:identity.legacyId,contentId:identity.contentId,...(classification?.value||autoClassification(selected)),classificationRevision:classification?.revision||0});
      }
      for(const state of store.list('publication')){
        const ident=store.resolve(state.id);
        if(state.status!=='published'||!state.publishedBody||ident?.entityKind!=='news'||seen.has(state.id))continue;
        const classification=store.get('classification',state.id);
        rows.push({...state.publishedBody,id:ident.legacyId,contentId:state.id,...(classification?.value||autoClassification(state.publishedBody)),classificationRevision:classification?.revision||0});seen.add(state.id);
      }
      if(!imported){store.put('meta','legacyImported',{at:new Date().toISOString()});imported=true;}
      return {...raw,news:rows};
    });}catch(error){if(error.status)throw error;throw Object.assign(Error('公开状态暂时无法确认，请稍后重试'),{status:503,cause:error});}
  }
  return {news};
}
