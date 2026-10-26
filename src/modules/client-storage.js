const memory=new Map();
export function readLocal(key,fallback=null,session=false){try{return JSON.parse((session?sessionStorage:localStorage).getItem(key)||'null')??fallback;}catch{return memory.get(key)??fallback;}}
export function writeLocal(key,value,session=false){memory.set(key,value);try{(session?sessionStorage:localStorage).setItem(key,JSON.stringify(value));return true;}catch{return false;}}
export function removeLocal(key,session=false){memory.delete(key);try{(session?sessionStorage:localStorage).removeItem(key);}catch{}}
