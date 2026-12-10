export function isWorkLinkInput(value){
 return typeof value==='string'&&value.length<=1000&&!/[\u0000-\u001f\u007f]/.test(value);
}

function isPublicHost(hostname){
 // URL canonicalizes IP addresses before we inspect the hostname.
 const host=hostname.toLowerCase().replace(/\.$/,'');
 if(host.startsWith('['))return /^\[[23]/.test(host);
 if(/^\d+\.\d+\.\d+\.\d+$/.test(host)){
  const [a,b]=host.split('.').map(Number);
  return a!==0&&a!==10&&a!==127&&!(a===169&&b===254)&&!(a===172&&b>=16&&b<=31)&&
   !(a===192&&b===168)&&!(a===100&&b>=64&&b<=127);
 }
 return host.includes('.')&&!host.endsWith('.localhost')&&!host.endsWith('.local')&&
  !host.endsWith('.internal')&&host!=='home.arpa'&&!host.endsWith('.home.arpa');
}

export function isPublicWorkHttps(url){
 return url.protocol==='https:'&&!url.username&&!url.password&&isPublicHost(url.hostname);
}

export function publicWorkHttps(value){
 if(!isWorkLinkInput(value))return '';
 try{
  const url=new URL(value.trim());
  return isPublicWorkHttps(url)?url.href:'';
 }catch{return '';}
}
