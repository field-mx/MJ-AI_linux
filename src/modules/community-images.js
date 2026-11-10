const allowed=new Set(['image/jpeg','image/png','image/webp']);
export async function prepareCommunityImage(file){
 if(!file||!allowed.has(file.type))throw Error('请选择 JPEG、PNG 或 WebP 图片，不支持 SVG');
 if(file.size>15*1024*1024)throw Error('原始图片不能超过15MB');
 const url=URL.createObjectURL(file),image=new Image();
 try{
  await new Promise((resolve,reject)=>{image.onload=resolve;image.onerror=()=>reject(Error('图片无法读取，请重新选择'));image.src=url;});
  if(!image.naturalWidth||!image.naturalHeight||image.naturalWidth*image.naturalHeight>80000000)throw Error('图片像素过大或无效，请选择较小的图片');
  let scale=Math.min(1,2048/Math.max(image.naturalWidth,image.naturalHeight)),quality=0.84,blob,width,height;
  for(let step=0;step<7;step++){
   width=Math.max(1,Math.round(image.naturalWidth*scale));height=Math.max(1,Math.round(image.naturalHeight*scale));
   const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;const context=canvas.getContext('2d',{alpha:false});if(!context)throw Error('浏览器无法处理图片');context.fillStyle='#ffffff';context.fillRect(0,0,width,height);context.drawImage(image,0,0,width,height);
   blob=await new Promise((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('图片处理失败')),'image/jpeg',quality));if(blob.size<=2_000_000)break;scale*=0.82;quality=Math.max(0.5,quality-0.08);
  }
  if(!blob||blob.type!=='image/jpeg'||blob.size>2_000_000)throw Error('图片处理后仍过大，请选择较小的图片');
  const bytes=new Uint8Array(await blob.arrayBuffer());let binary='';for(let start=0;start<bytes.length;start+=8192)binary+=String.fromCharCode(...bytes.subarray(start,start+8192));
  return {dataBase64:btoa(binary),mimeType:'image/jpeg',width,height,alt:'作者配图'};
 }finally{URL.revokeObjectURL(url);}
}
