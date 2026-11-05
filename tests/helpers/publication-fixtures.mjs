import {readFileSync} from 'node:fs';import {scryptSync} from 'node:crypto';
export function businessFixture(){
 const base=JSON.parse(readFileSync(new URL('../fixtures/business-store.json',import.meta.url)));
 const salt='isolated-publication-fixture',passwordHash=scryptSync('Test123456',salt,64).toString('hex');
 base.users=['operator','reviewer','member','other'].map(id=>({id,email:id+'@example.test',name:id,company:'Isolated fixture',role:'member',isAdmin:['operator','reviewer'].includes(id),isDemo:false,emailVerifiedAt:'2026-10-01T00:00:00Z',createdAt:'2026-10-01T00:00:00Z',passwordSalt:salt,passwordHash}));return base;
}
export async function login(s,id='operator'){
 const r=await fetch(s.baseUrl+'/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:id+'@example.test',password:'Test123456'})});
 if(r.status!==200)throw Error('Fixture login failed: '+await r.text());
 return {cookie:r.headers.getSetCookie().find(x=>x.startsWith('mijie_session=')).split(';')[0],origin:s.baseUrl,'content-type':'application/json'};
}
