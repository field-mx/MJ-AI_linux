#!/usr/bin/env python3
"""Discover public source images; candidates are never published or deemed licensed.

Example: python3 scripts/collect-news-images.py --content /absolute/content-store.json
         --output /absolute/private/news-image-candidates.json
Review the image owner's terms before adding an exact article/asset association to
config/news-presentation.json. Approved assets are cached under assets/portal/source-images.
"""
import argparse,concurrent.futures,json,os,re,tempfile
from datetime import datetime,timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin,urlsplit
from urllib.request import Request,build_opener,HTTPRedirectHandler

IMAGE_HOSTS={'huggingface.co','cdn-uploads.huggingface.co','raw.githubusercontent.com','www.datocms-assets.com','qianwen-res.oss-cn-beijing.aliyuncs.com','qianwen-res.oss-accelerate.aliyuncs.com'}
MAX_BYTES=4*1024*1024

def safe_https(value,hosts):
 try:
  u=urlsplit(value)
  return u.scheme=='https'and u.hostname in hosts and not u.username and not u.password and u.port in(None,443)
 except(ValueError,TypeError):return False

def validate_page(url):
 if not safe_https(url,{'huggingface.co'}):raise ValueError('Only configured public Hugging Face pages are allowed')
 path=urlsplit(url).path
 if not(re.fullmatch(r'/blog/[A-Za-z0-9][A-Za-z0-9/_-]*',path)or re.fullmatch(r'/(Qwen|deepseek-ai|meta-llama|mistralai)/[A-Za-z0-9._-]+',path)):
  raise ValueError('Unsupported public article/model path')
 return url

class Images(HTMLParser):
 def __init__(self,page):super().__init__(convert_charrefs=True);self.page=page;self.rows=[];self.skip=0
 def handle_starttag(self,tag,attrs):
  if tag in('script','style'):self.skip+=1;return
  if self.skip:return
  a=dict(attrs);kind=None;url=None
  if tag=='meta':
   key=a.get('property',a.get('name','')).lower()
   if key in('og:image','og:image:url','twitter:image','twitter:image:src'):kind='og'if key.startswith('og:')else'twitter';url=a.get('content')
  elif tag=='img':
   if any(a.get(k,'').isdigit()and int(a[k])<=2 for k in('width','height')):return
   kind='body';url=a.get('src')or a.get('data-src')
  if not url:return
  url=urljoin(self.page,url.strip())
  if not safe_https(url,IMAGE_HOSTS)or re.search(r'avatar|/front/|(?:^|[/_-])logo(?:[._/-]|$)|social-thumbnails',url,re.I):return
  self.rows.append({'url':url,'kind':kind,'alt':a.get('alt','')[:500],'rightsStatus':'pending'})
 def handle_endtag(self,tag):
  if tag in('script','style')and self.skip:self.skip-=1

def image_candidates(html,page):
 validate_page(page);p=Images(page);p.feed(html);rows=[];seen=set()
 for r in sorted(p.rows,key=lambda r:{'og':0,'twitter':1,'body':2}[r['kind']]):
  if r['url']not in seen:seen.add(r['url']);rows.append(r)
 return rows[:20]

class NoRedirect(HTTPRedirectHandler):
 def redirect_request(self,*args,**kwargs):return None

def fetch_page(url,opener=None):
 validate_page(url);opener=opener or build_opener(NoRedirect())
 req=Request(url,headers={'User-Agent':'MijieAI-Content/1.2 (public image metadata)','Accept':'text/html'})
 with opener.open(req,timeout=12)as response:
  if response.headers.get_content_type()!='text/html':raise ValueError('Expected an HTML page')
  if int(response.headers.get('Content-Length','0'))>MAX_BYTES:raise ValueError('Page exceeds size limit')
  body=response.read(MAX_BYTES+1)
  if len(body)>MAX_BYTES:raise ValueError('Page exceeds size limit')
  return body.decode('utf-8','replace')

def collect(news):
 row={'newsId':news['id'],'canonicalUrl':news['canonicalUrl'],'originalTitle':news.get('originalTitle')or news.get('displayTitle'),'checkedAt':datetime.now(timezone.utc).isoformat(),'candidates':[]}
 try:row['candidates']=image_candidates(fetch_page(row['canonicalUrl']),row['canonicalUrl'])
 except Exception as e:row['error']=str(e)[:250]
 return row

def main():
 p=argparse.ArgumentParser(description=__doc__);p.add_argument('--content',type=Path,required=True);p.add_argument('--output',type=Path,required=True);args=p.parse_args()
 root=Path(__file__).resolve().parents[1];out=args.output.resolve()
 if out.suffix!='.json'or any(out.is_relative_to(root/d)for d in('src','dist','data/uploads')):p.error('Output must be a private JSON report outside public assets')
 news=[n for n in json.loads(args.content.read_text())['news']if n.get('sourceId')in('hf-blog','hf-qwen','hf-deepseek-ai','hf-meta-llama','hf-mistralai')][:100]
 with concurrent.futures.ThreadPoolExecutor(max_workers=3)as ex:rows=list(ex.map(collect,news))
 report={'checkedAt':datetime.now(timezone.utc).isoformat(),'note':'Image discovery only. Public availability does not grant republication rights. All candidates need review.','items':rows}
 out.parent.mkdir(parents=True,exist_ok=True);fd,temp=tempfile.mkstemp(prefix='.news-images-',dir=out.parent)
 try:
  with os.fdopen(fd,'w')as f:json.dump(report,f,ensure_ascii=False,indent=2)
  os.replace(temp,out)
 finally:
  if os.path.exists(temp):os.unlink(temp)
 print(json.dumps({'news':len(rows),'pagesWithCandidates':sum(bool(r['candidates'])for r in rows),'errors':sum('error'in r for r in rows),'report':str(out)},ensure_ascii=False))

if __name__=='__main__':main()
