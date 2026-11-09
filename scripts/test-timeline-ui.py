"""Real-browser checks using isolated data, profile and sourced catalog fixtures."""
import base64,hashlib,json,os,socket,subprocess,tempfile,time,urllib.request
from pathlib import Path
import websocket
ROOT=Path.cwd();OUT=ROOT/'.execution/screenshots';OUT.mkdir(parents=True,exist_ok=True)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def port():
    with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
def wait(fn):
    deadline=time.time()+20
    while time.time()<deadline:
        try:
            value=fn()
            if value:return value
        except Exception:pass
        time.sleep(.1)
    raise AssertionError('Timed out waiting for timeline')
with tempfile.TemporaryDirectory(prefix='mijie-timeline-') as folder:
    folder=Path(folder);http=port();debug=port();flags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0
    salt='isolated-timeline-operator';password=hashlib.scrypt(b'Test123456',salt=salt.encode(),n=16384,r=8,p=1,dklen=64).hex()
    operator={'id':'timeline-operator','email':'timeline@example.test','name':'Timeline test operator','role':'member','isAdmin':True,'isDemo':False,'emailVerifiedAt':'2026-01-01T00:00:00Z','createdAt':'2026-01-01T00:00:00Z','passwordSalt':salt,'passwordHash':password}
    (folder/'store.json').write_text(json.dumps({'users':[operator],'sellers':[],'demands':[],'rooms':[],'messages':[],'orders':[],'portfolios':[]}),encoding='utf-8')
    (folder/'content-store.json').write_text(json.dumps({'contentSchemaVersion':1,'sources':[],'news':[],'models':[],'priceOffers':[],'rankings':[]}),encoding='utf-8')
    env={**os.environ,'PORT':str(http),'DATA_PATH':str(folder/'store.json'),'CONTENT_DATA_PATH':str(folder/'content-store.json'),'NEWS_REFRESH_ENABLED':'0'}
    with open(folder/'server.log','wb') as log:
        server=subprocess.Popen(['node','server.mjs'],env=env,cwd=ROOT,stdout=log,stderr=log,creationflags=flags);browser=None;ws=None
        try:
            wait(lambda:opener.open(f'http://127.0.0.1:{http}/api/health',timeout=1).status==200)
            seed="import fs from 'node:fs';import {createPublicationStore} from './server/storage/publication-store.mjs';import {importTimelineCatalog} from './server/domain/timeline-content.mjs';const s=createPublicationStore(process.argv[1]);try{console.log(JSON.stringify(importTimelineCatalog(s,JSON.parse(fs.readFileSync('config/ai-timeline.json')),{apply:true,authorization:'isolated browser test fixture'})))}finally{s.close()}"
            subprocess.run(['node','--input-type=module','-e',seed,str(folder/'publishing.sqlite')],cwd=ROOT,check=True,capture_output=True,creationflags=flags)
            binary=os.environ.get('TIMELINE_BROWSER_BINARY',r'C:\Program Files\Google\Chrome\Application\chrome.exe')
            browser=subprocess.Popen([binary,'--headless=new','--no-proxy-server','--no-first-run',f'--user-data-dir={folder}/browser',f'--remote-debugging-port={debug}','about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=flags)
            tabs=wait(lambda:json.load(opener.open(f'http://127.0.0.1:{debug}/json/list',timeout=1)))
            tab=next(t for t in tabs if t['type']=='page' and not t['url'].startswith('chrome-extension:'))
            ws=websocket.create_connection(tab['webSocketDebuggerUrl'],suppress_origin=True,timeout=10);seq=0
            def cdp(method,params=None):
                global seq
                seq+=1;ws.send(json.dumps({'id':seq,'method':method,'params':params or {}}))
                while True:
                    result=json.loads(ws.recv())
                    if result.get('id')==seq:
                        if 'error' in result:raise AssertionError(result['error'])
                        return result.get('result',{})
            def js(code):
                result=cdp('Runtime.evaluate',{'expression':code,'returnByValue':True,'awaitPromise':True})
                if 'exceptionDetails' in result:raise AssertionError(result['exceptionDetails'])
                return result['result'].get('value')
            def navigate(query):
                cdp('Page.navigate',{'url':f'http://127.0.0.1:{http}/?view=timeline'+query})
                wait(lambda:js("document.querySelector('#redesign-content')?.dataset.ready==='true'&&!!document.querySelector('.timeline-page')"))
            def ready():return js("document.querySelector('#redesign-content')?.dataset.ready==='true'")
            cdp('Page.enable');navigate('')
            assert js("document.querySelectorAll('.tl-card').length")==12
            assert js("document.querySelectorAll('.tl-card .tl-visual svg').length")==12
            assert js("document.querySelector('.tl-results').textContent.includes('12')")
            for width in [360,390,768,1280,1920]:
                cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':1100,'deviceScaleFactor':1,'mobile':width<768});time.sleep(.15)
                assert js('document.documentElement.scrollWidth<=innerWidth+2'),('overflow',width)
                assert js("[...document.querySelectorAll('.tl-card')].every(e=>e.scrollWidth<=e.clientWidth+2)"),('card overflow',width)
                cols=js("getComputedStyle(document.querySelector('.tl-grid')).gridTemplateColumns.split(' ').length")
                assert cols==(1 if width<600 else 2),(width,cols)
                js("document.querySelectorAll('.tl-org img').forEach(i=>i.loading='eager')")
                wait(lambda:js("[...document.querySelectorAll('.tl-org img')].every(i=>i.complete&&i.naturalWidth>0)"))
                if width in [390,1280]:OUT.joinpath(f'timeline-{width}.png').write_bytes(base64.b64decode(cdp('Page.captureScreenshot',{'format':'png','captureBeyondViewport':False})['data']))
                print(f'PASS timeline layout width={width}',flush=True)
            cdp('Emulation.setDeviceMetricsOverride',{'width':1280,'height':1100,'deviceScaleFactor':1,'mobile':False})
            navigate('&q=%E9%98%BF%E5%B0%94%E6%B3%95%E7%8B%97')
            assert js("document.querySelectorAll('.tl-card').length")==1
            assert js("document.querySelector('.tl-date').textContent.includes('2016年3月15日')")
            js("document.querySelector('.tl-sources summary').click()")
            assert js("document.querySelector('.tl-sources details').open")
            assert js("document.querySelector('.tl-card').textContent.includes('为什么轰动')")
            navigate('&q=Seedance')
            assert js("document.querySelectorAll('.tl-card').length")==1
            assert js("document.querySelector('.tl-sources a:nth-of-type(1)').href.includes('seed.bytedance.com')")
            assert js("[...document.querySelectorAll('.tl-sources a')].some(a=>a.href.includes('apnews.com'))")
            navigate('&category=model&organization=DeepSeek&q=R1')
            assert js("document.querySelectorAll('.tl-card').length")==1
            assert js("document.querySelector('.tl-card h2').textContent.includes('R1')")
            source=js("document.querySelector('.tl-card .tl-sources a').href");assert source=='https://deepseek.com/en/news/deepseek-r1/',source
            js("document.querySelector('[name=q]').value='not-a-real-term-67890';document.querySelector('#timeline-filters').requestSubmit()")
            wait(lambda:ready() and js("!!document.querySelector('.tl-grid .rd-empty')"));assert js("new URLSearchParams(location.search).get('organization')==='DeepSeek'&&new URLSearchParams(location.search).get('category')==='model'")
            cdp('Page.reload');wait(lambda:ready() and js("!!document.querySelector('.tl-grid .rd-empty')"))
            navigate('');assert js("document.querySelector('.tl-date').textContent.includes('1997年5月')")
            assert js("!document.querySelector('.tl-tabs')")
            assert js("document.querySelector('#global-nav [aria-current=page]').textContent.includes('AI是什么')")
            print('PASS public milestones, AlphaGo match date, Seedance reporting, source, company/search and refresh',flush=True)
            content_id=js("document.querySelector('.tl-card').id")
            assert js("fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'timeline@example.test',password:'Test123456'})}).then(r=>r.status)")==200
            cdp('Page.navigate',{'url':f'http://127.0.0.1:{http}/?view=editorial&id={content_id}&kind=timeline'})
            wait(lambda:js("!!document.querySelector('#editorial-form')"))
            assert js("document.querySelector('[name=eventDate]').type")=='text'
            assert js("document.querySelector('[name=eventDate]').value")=='1997-05'
            assert js("document.querySelector('[name=visualSteps]').value.split('\\n').length")==3
            js("document.querySelector('[name=eventDate]').value='1997';document.querySelector('[name=significance]').value='PRIVATE browser working revision';document.querySelector('#editorial-form').requestSubmit()")
            wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='2'"))
            assert js("fetch('/api/public/timeline').then(r=>r.json()).then(d=>d.items.find(x=>x.contentId==='"+content_id+"').eventDate)")=='1997-05'
            print('PASS operator edits month/year precision and diagram fields; unpublished revision stays private',flush=True)
        finally:
            if ws:ws.close()
            if browser:browser.terminate();browser.wait(timeout=10)
            server.terminate();server.wait(timeout=10)
