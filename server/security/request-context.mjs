import {isIP} from 'node:net';
const loopback=address=>['127.0.0.1','::1','::ffff:127.0.0.1'].includes(address);
const normalize=address=>address?.startsWith('::ffff:')?address.slice(7):address;
// The reverse proxy overwrites X-Real-IP. Remote peers cannot assert this header.
export function clientAddress(req){
 const peer=req.socket?.remoteAddress||'unknown',forwarded=req.headers?.['x-real-ip'];
 return normalize(loopback(peer)&&typeof forwarded==='string'&&isIP(forwarded)?forwarded:peer);
}
// A proxy's loopback connection is never authorization for local server control.
export function isDirectLocalRequest(req){
 return loopback(req.socket?.remoteAddress)&&!['forwarded','x-real-ip','x-forwarded-for','x-forwarded-proto'].some(name=>req.headers?.[name]!==undefined);
}
