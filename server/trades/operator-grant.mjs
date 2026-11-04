// Offline owner-authorized role assignment. This never marks an email verified.
export function grantOperator(store,email,now=new Date().toISOString()){
 const normalized=String(email||'').trim().toLowerCase();if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized))throw Error('请提供有效的已注册账号邮箱');
 const users=store.users.filter(u=>String(u.email||'').trim().toLowerCase()===normalized);if(users.length!==1)throw Error('授权账号不存在或不唯一');const user=users[0];if(user.isDemo||!user.passwordHash||!user.passwordSalt)throw Error('不能授予演示或无登录身份账号运营权限');
 user.isAdmin=true;user.operatorGrantedAt=user.operatorGrantedAt||now;return{userId:user.id,email:normalized,operatorGrantedAt:user.operatorGrantedAt};
}
