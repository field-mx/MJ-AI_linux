"""Exercise real header text geometry without touching the user's browser profile."""
import base64,hashlib,json,os,socket,subprocess,tempfile,time,urllib.request
from pathlib import Path
import websocket

ROOT=Path.cwd();OUT=ROOT/'.execution/screenshots';OUT.mkdir(parents=True,exist_ok=True)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def port():
    with socket.socket() as s:s.bind(('127.0.0.1',0));return s.getsockname()[1]
def wait(fn):
    deadline=time.time()+15
    while time.time()<deadline:
        try:
            value=fn()
            if value:return value
        except Exception:pass
        time.sleep(.1)
    raise AssertionError('Timed out waiting for preview')
with tempfile.TemporaryDirectory(prefix='mijie-header-') as folder:
    folder=Path(folder);http=port();debug=port();flags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0
    salt='isolated-header-fixture';password=hashlib.scrypt(b'Test123456',salt=salt.encode(),n=16384,r=8,p=1,dklen=64).hex()
    operator={'id':'header-operator','email':'header@example.test','name':'Header operator','role':'member','isAdmin':True,'isDemo':False,'emailVerifiedAt':'2026-01-01T00:00:00Z','createdAt':'2026-01-01T00:00:00Z','passwordSalt':salt,'passwordHash':password}
    (folder/'store.json').write_text(json.dumps({'users':[operator],'sellers':[],'demands':[],'rooms':[],'messages':[],'orders':[],'portfolios':[]}),encoding='utf-8')
    (folder/'content-store.json').write_text(json.dumps({'contentSchemaVersion':1,'sources':[],'news':[],'models':[],'priceOffers':[],'rankings':[]}),encoding='utf-8')
    env={**os.environ,'PORT':str(http),'DATA_PATH':str(folder/'store.json'),'CONTENT_DATA_PATH':str(folder/'content-store.json'),'NEWS_REFRESH_ENABLED':'0'}
    with open(folder/'server.log','wb') as log:
        server=subprocess.Popen(['node','server.mjs'],env=env,cwd=ROOT,stdout=log,stderr=log,creationflags=flags);chrome=None;ws=None
        try:
            wait(lambda:opener.open(f'http://127.0.0.1:{http}/api/health',timeout=1).status==200)
            binary=os.environ.get('HEADER_BROWSER_BINARY',r'C:\Program Files\Google\Chrome\Application\chrome.exe')
            chrome=subprocess.Popen([binary,'--headless=new','--no-proxy-server','--no-first-run',f'--user-data-dir={folder}/chrome',f'--remote-debugging-port={debug}','about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=flags)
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
            cdp('Page.enable')
            cdp('Page.navigate',{'url':f'http://127.0.0.1:{http}/?view=learn'})
            wait(lambda:js("document.querySelector('#redesign-content')?.dataset.ready==='true'"))
            metrics="""(()=>{const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};return {width:innerWidth,scroll:document.documentElement.scrollWidth,nav:[...document.querySelectorAll('#global-nav a')].map(e=>{const r=document.createRange();r.selectNodeContents(e);return {text:e.textContent,box:rect(e),textBox:rect(r),display:getComputedStyle(e).display}}),brand:rect(document.querySelector('.global-brand-slot')),search:rect(document.querySelector('#global-search')),account:rect(document.querySelector('.global-account')),accountItems:[...document.querySelector('.global-account').children].map(rect).filter(r=>r.width&&r.height)}})()"""
            def overlaps(a,b):return min(a['right'],b['right'])-max(a['left'],b['left'])>1 and min(a['bottom'],b['bottom'])-max(a['top'],b['top'])>1
            scenarios=[(w,d,'guest') for w,d in [(390,1),(767,1),(768,1),(1024,1),(1280,1),(1440,1),(1920,1),(1280,1.5),(960,2)]]+[(w,1,'operator') for w in [390,768,1280,1920]]
            logged_in=False
            for width,dpr,role in scenarios:
                if role=='operator' and not logged_in:
                    assert js("fetch('/api/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'header@example.test',password:'Test123456'})}).then(r=>r.status)")==200
                    cdp('Page.navigate',{'url':f'http://127.0.0.1:{http}/?view=learn'})
                    wait(lambda:js("document.querySelector('#redesign-content')?.dataset.ready==='true'&&!!document.querySelector('#operator-entry')"));logged_in=True
                cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':950,'deviceScaleFactor':dpr,'mobile':width<768});time.sleep(.15);m=js(metrics)
                assert m['scroll']<=width+2,('page overflow',m)
                for i,item in enumerate(m['nav']):
                    b,t=item['box'],item['textBox']
                    assert t['left']>=b['left']-1 and t['right']<=b['right']+1 and t['top']>=b['top']-1 and t['bottom']<=b['bottom']+1,('text escapes button',width,item)
                    for next_item in m['nav'][i+1:]:assert not overlaps(b,next_item['box']),('navigation overlap',width)
                    for key in ['brand','search','account']:assert not overlaps(b,m[key]),('header overlap',width,key)
                assert not overlaps(m['brand'],m['search']) and not overlaps(m['brand'],m['account']) and not overlaps(m['search'],m['account']),('controls overlap',width)
                for i,item in enumerate(m['accountItems']):
                    assert item['left']>=m['account']['left']-1 and item['right']<=m['account']['right']+1,('account item overflow',width,role,item)
                    for other in m['accountItems'][i+1:]:assert not overlaps(item,other),('account items overlap',width,role)
                if width>=1024:assert abs(m['brand']['top']-m['search']['top'])<60 and m['search']['width']<=440,('desktop header too tall/wide',width,m)
                if width in [390,1280,1920] and dpr==1:OUT.joinpath(f'header-{role}-{width}.png').write_bytes(base64.b64decode(cdp('Page.captureScreenshot',{'format':'png'})['data']))
                print(f'PASS header role={role} width={width} dpr={dpr}',flush=True)
            for view in ['learn','applications','use-ai']:
                js("document.querySelector('#global-nav a[href=\"?view="+view+"\"]').click()")
                wait(lambda:js("new URLSearchParams(location.search).get('view')==='"+view+"'&&document.querySelector('#redesign-content')?.dataset.ready==='true'"))
                assert js("document.querySelector('#global-nav [aria-current=page]').getAttribute('href')")=='?view='+view
            print('PASS all navigation clicks',flush=True)
        finally:
            if ws:ws.close()
            if chrome:chrome.terminate();chrome.wait(timeout=10)
            server.terminate();server.wait(timeout=10)
