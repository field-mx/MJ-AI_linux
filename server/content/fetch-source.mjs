// Only configured public HTTPS endpoints are fetched. Redirects are never followed.
export async function fetchSource(source,{fetchImpl=fetch,maxBytes=Math.min(source.maxResponseBytes||5*1024*1024,10*1024*1024),sleep=ms=>new Promise(r=>setTimeout(r,ms)),metadata=false,validators={}}={}){
 const url=new URL(source.endpoint);
 if(url.protocol!=='https:'||url.username||url.password||!(source.allowedHosts||[]).includes(url.hostname))throw Error('Source must use approved HTTPS host');
 for(let attempt=0;attempt<2;attempt++){
  try{
   const response=await fetchImpl(url,{redirect:'manual',signal:AbortSignal.timeout(12000),headers:{accept:source.format==='rss'?'application/rss+xml, application/xml':['text','csv','html','js'].includes(source.format)?'text/plain, text/csv, text/html':'application/json','user-agent':'MijieAI-Content/1.1 (public metadata cache)',...(metadata&&validators.etag?{'if-none-match':validators.etag}:{}),...(metadata&&validators.lastModified?{'if-modified-since':validators.lastModified}:{})}});
   const info={etag:response.headers.get('etag'),lastModified:response.headers.get('last-modified')};
   if(response.status===304&&metadata)return {...info,notModified:true};
   if(response.status>=300&&response.status<400)throw Error('Source redirect rejected');
   if(response.status===429||response.status>=500){if(attempt===0){await sleep(500);continue;}}
   if(!response.ok)throw Error('Source HTTP '+response.status);
   if(Number(response.headers.get('content-length'))>maxBytes)throw Error('Source response too large');
   const chunks=[];let size=0;
   for await(const chunk of response.body){size+=chunk.byteLength;if(size>maxBytes){throw Error('Source response too large');}chunks.push(chunk);}
   const body=Buffer.concat(chunks).toString('utf8');
   if(['rss','text','csv','html','js'].includes(source.format)){if(!body.trim())throw Error('Source returned empty data');return metadata?{...info,body}:body;}
   const raw=JSON.parse(body);
   if(!raw||(Array.isArray(raw)&&raw.length===0)||(Array.isArray(raw.data)&&raw.data.length===0))throw Error('Source returned empty data');
   return metadata?{...info,body:raw}:raw;
  }catch(error){if(attempt===0&&['TimeoutError','AbortError'].includes(error.name)){await sleep(500);continue;}throw error;}
 }
}
