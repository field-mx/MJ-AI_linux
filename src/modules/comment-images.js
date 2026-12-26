import {h} from './shared-ui.js';
import {request} from './api-client.js';
import {clientId} from './client-id.js';

const allowed = ['image/jpeg','image/png','image/webp','image/gif'];
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
export const imagePicker = `<button type="button" class="xhs-at-btn comment-image-picker" data-comment-pick aria-label="添加评论图片">
  <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 4-4 3 3 4-5 6 6"/></svg>
</button><input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple hidden data-comment-files>`;
export const imagePreview = '<div class="comment-upload-strip" data-comment-previews></div><p role="status" data-comment-upload></p>';
export const pendingImages = ids => (ids || []).filter(validId).map(id=>({id,url:'/api/me/community/media/'+id}));

export function commentThumbnails(images) {
  if (!Array.isArray(images)) return '';
  const buttons = images.slice(0,3).map(({id,url},i) => {
    if (!validId(id) || !['/api/me/community/media/'+id,'/api/public/community/media/'+id].includes(url)) return '';
    return `<button type="button" data-comment-zoom aria-label="放大第 ${i+1} 张评论图片"><img src="${h(url)}" alt="评论图片 ${i+1}" loading="lazy"></button>`;
  }).join('');
  return buttons ? `<div class="comment-thumbnails">${buttons}</div>` : '';
}

export function mountCommentLightbox(root,signal) {
  const doc = root.ownerDocument;
  let dialog;
  function close() {
    if (!dialog) return;
    dialog.close();
    dialog.remove();
    dialog = null;
  }
  root.addEventListener('click',event=>{
    const button = event.target.closest('[data-comment-zoom]');
    if (!button || dialog) return;
    event.preventDefault();
    event.stopPropagation();
    dialog = doc.createElement('dialog');
    dialog.className='comment-lightbox';
    dialog.setAttribute('aria-label','评论图片预览');
    const image=button.querySelector('img').cloneNode();
    image.loading='eager';
    const dismiss=doc.createElement('button');
    dismiss.type='button';
    dismiss.textContent='×';
    dismiss.setAttribute('aria-label','关闭图片');
    dialog.append(image,dismiss);
    dialog.addEventListener('click',e=>{
      e.stopPropagation();
      if(e.target===dialog||e.target===dismiss)close();
    });
    dialog.addEventListener('cancel',e=>{e.preventDefault();e.stopPropagation();close();});
    dialog.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();e.stopPropagation();close();}
    });
    doc.body.append(dialog);
    dialog.showModal();
    dismiss.focus({preventScroll:true});
  },{signal});
  signal.addEventListener('abort',close,{once:true});
}

async function imagePayload(file,ownerId,signal) {
  if (!allowed.includes(file.type) || file.size<1 || file.size>5*1024*1024)
    throw Error('请上传不超过 5 MB 的 JPG、PNG、WebP 或 GIF 图片。');
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    image.src=url;
    await image.decode();
    signal.throwIfAborted();
    const dataBase64=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(reader.result.split(',')[1]);
      reader.onerror=()=>reject(Error('图片读取失败，请重新选择。'));
      reader.readAsDataURL(file);
    });
    return {actorId:ownerId,requestId:clientId(),mimeType:file.type,width:image.naturalWidth,
      height:image.naturalHeight,dataBase64,alt:'评论图片'};
  } finally { URL.revokeObjectURL(url); }
}

export function mountCommentImages(form,signal,ownerId,initial,changed) {
  const files=form?.querySelector?.('[data-comment-files]');
  const values=[...(initial||[])].filter(validId).slice(0,3);
  const state={ids:values, uploading:false, replace(next){values.splice(0,values.length,...next.filter(validId).slice(0,3));paint();}};
  if (!files) return state;
  const previews=form.querySelector('[data-comment-previews]'), status=form.querySelector('[data-comment-upload]');
  const pick=form.querySelector('[data-comment-pick]');
  function paint(){
    if(!files)return;
    previews.innerHTML=values.map((id,i)=>`<span><img src="/api/me/community/media/${h(id)}" alt="评论配图 ${i+1}">
      <button type="button" data-remove-comment-image="${i}" aria-label="移除第 ${i+1} 张图片">×</button></span>`).join('');
    pick.disabled=state.uploading||values.length>=3;
    if(!state.uploading)status.textContent='';
  }
  async function upload(selected){
    if(!selected.length||form.inert||state.uploading)return;
    if(!ownerId){status.textContent='请先登录。';return;}
    if(values.length+selected.length>3){status.textContent='每条评论最多 3 张图片。';return;}
    state.uploading=true;
    pick.disabled=true;
    changed([...values]);
    let error='';
    try{
      for(const [index,file] of selected.entries()){
        status.textContent='正在上传图片 '+(index+1)+' / '+selected.length;
        const payload=await imagePayload(file,ownerId,signal);
        const {image}=await request('/api/me/community/comment-images',{method:'POST',signal,body:JSON.stringify(payload)});
        signal.throwIfAborted();
        if(!validId(image?.id)||image.url!=='/api/me/community/media/'+image.id)throw Error('图片上传失败，请重试。');
        values.push(image.id);
        paint();
        changed([...values]);
      }
    }catch(e){error=e.name==='EncodingError'?'图片格式无效。':e.message;}
    finally{
      state.uploading=false;
      if(!signal.aborted){
        paint();
        status.textContent=error;
        changed([...values]);
      }
    }
  }
  pick.addEventListener('click',()=>files.click(),{signal});
  files.addEventListener('change',()=>{const selected=[...files.files];files.value='';void upload(selected);},{signal});
  form.addEventListener('paste',e=>{
    const images=[...(e.clipboardData?.files||[])].filter(file=>file.type.startsWith('image/'));
    if(images.length){e.preventDefault();void upload(images);}
  },{signal});
  previews.addEventListener('click',e=>{
    const button=e.target.closest('[data-remove-comment-image]');
    if(!button||form.inert)return;
    values.splice(Number(button.dataset.removeCommentImage),1);
    paint();
    changed([...values]);
  },{signal});
  paint();
  return state;
}
