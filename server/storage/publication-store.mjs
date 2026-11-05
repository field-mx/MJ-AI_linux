import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,existsSync,writeFileSync} from 'node:fs';
import {dirname} from 'node:path';
import {randomUUID} from 'node:crypto';

export function canonicalSource(value){
  if(!value)return null;
  const u=new URL(value);if(u.protocol!=='https:'||u.username||u.password)throw Object.assign(Error('来源必须为 HTTPS'),{status:400});
  u.hash='';return u.href;
}
export function createPublicationStore(path){
  mkdirSync(dirname(path),{recursive:true});
  const marker=path+'.initialized';
  if(existsSync(marker)&&!existsSync(path))throw Object.assign(Error('内容状态数据库缺失，拒绝从旧缓存重建公开状态'),{status:503});
  const db=new DatabaseSync(path);
  db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;');
  const version=db.prepare('PRAGMA user_version').get().user_version;
  if(version>2){db.close();throw Error('不支持更高版本的内容数据库');}
  if(existsSync(marker)&&(![1,2].includes(version)||['identities','aliases','records',...(version>=2?['comments']:[])].some(name=>!db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").get(name)))){
    db.close();throw Object.assign(Error('内容状态数据库损坏，拒绝从旧缓存重建公开状态'),{status:503});
  }
  db.exec(`BEGIN IMMEDIATE;
    CREATE TABLE IF NOT EXISTS identities(content_id TEXT PRIMARY KEY,kind TEXT NOT NULL,legacy_id TEXT NOT NULL,UNIQUE(kind,legacy_id));
    CREATE TABLE IF NOT EXISTS aliases(alias TEXT PRIMARY KEY,content_id TEXT NOT NULL REFERENCES identities(content_id));
    CREATE TABLE IF NOT EXISTS records(namespace TEXT NOT NULL,id TEXT NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(namespace,id));
    CREATE TABLE IF NOT EXISTS comments(id TEXT PRIMARY KEY,content_id TEXT NOT NULL REFERENCES identities(content_id),payload TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS comments_target ON comments(content_id);
    PRAGMA user_version=2; COMMIT;`);
  writeFileSync(marker,'2\n');
  const get=(namespace,id)=>{const row=db.prepare('SELECT payload FROM records WHERE namespace=? AND id=?').get(namespace,id);return row?JSON.parse(row.payload):null;};
  const list=namespace=>db.prepare('SELECT payload FROM records WHERE namespace=? ORDER BY rowid').all(namespace).map(r=>JSON.parse(r.payload));
  const put=(namespace,id,value)=>{db.prepare('INSERT INTO records VALUES(?,?,?) ON CONFLICT(namespace,id) DO UPDATE SET payload=excluded.payload').run(namespace,id,JSON.stringify(value));return value;};
  const tx=fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}};
  function identity(kind,legacyId,url){
    const key=`${kind}:${legacyId}`,canonical=url?`url:${canonicalSource(url)}`:null;
    let row=db.prepare('SELECT i.* FROM aliases a JOIN identities i USING(content_id) WHERE alias=?').get(key);
    if(!row&&canonical)row=db.prepare('SELECT i.* FROM aliases a JOIN identities i USING(content_id) WHERE alias=?').get(canonical);
    if(!row){row={content_id:'ct_'+randomUUID(),kind,legacy_id:legacyId};db.prepare('INSERT INTO identities VALUES(?,?,?)').run(row.content_id,kind,legacyId);}
    for(const alias of [key,canonical].filter(Boolean)){
      const old=db.prepare('SELECT content_id FROM aliases WHERE alias=?').get(alias);
      if(old&&old.content_id!==row.content_id)throw Object.assign(Error('内容来源身份冲突，需人工核对'),{status:409});
      db.prepare('INSERT OR IGNORE INTO aliases VALUES(?,?)').run(alias,row.content_id);
    }
    return {contentId:row.content_id,entityKind:row.kind,legacyId:row.legacy_id};
  }
  const resolve=id=>{const row=db.prepare('SELECT * FROM identities WHERE content_id=?').get(id);return row?{contentId:row.content_id,entityKind:row.kind,legacyId:row.legacy_id}:null;};
  const alias=(kind,id)=>{const row=db.prepare('SELECT i.* FROM aliases a JOIN identities i USING(content_id) WHERE a.alias=?').get(`${kind}:${id}`);return row?{contentId:row.content_id,entityKind:row.kind,legacyId:row.legacy_id}:null;};
  const comment=id=>{const r=db.prepare('SELECT payload FROM comments WHERE id=?').get(id);return r?JSON.parse(r.payload):null;};
  const comments=contentId=>db.prepare('SELECT payload FROM comments'+(contentId?' WHERE content_id=?':'')).all(...(contentId?[contentId]:[])).map(r=>JSON.parse(r.payload));
  const saveComment=row=>{db.prepare('INSERT INTO comments VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET payload=excluded.payload').run(row.id,row.contentId,JSON.stringify(row));return row;};
  return {db,get,list,put,tx,identity,resolve,alias,comment,comments,saveComment,remove:(ns,id)=>db.prepare('DELETE FROM records WHERE namespace=? AND id=?').run(ns,id),close:()=>db.close()};
}
