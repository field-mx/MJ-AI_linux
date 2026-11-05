export function resolveProductionPolicy({argv=[],env={}}={}){
 const flag=argv.includes('--production');if(flag&&env.APP_MODE&&env.APP_MODE!=='production')throw Error('生产启动参数与应用模式冲突');
 const mode=flag||env.APP_MODE==='production'?'production':env.APP_MODE==='test'?'test':'development';
 return {mode,strictProduction:mode==='production',allowDemo:mode!=='production'&&(mode==='test'||env.ENABLE_DEMO==='1'),siteOrigin:env.PUBLIC_SITE_URL?new URL(env.PUBLIC_SITE_URL).origin:null};
}
export function requireRealOperator(user){if(!user||user.disabledAt||user.isDemo||!user.isAdmin||!user.emailVerifiedAt)throw Object.assign(Error('需要正式运营权限'),{status:403});return user;}
