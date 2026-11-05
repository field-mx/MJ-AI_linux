# -*- coding: utf-8 -*-
import base64,json,os,socket,subprocess,tempfile,time,urllib.request,hashlib
from pathlib import Path
import websocket

ROOT=Path.cwd();OUT=ROOT/'.execution/screenshots';OUT.mkdir(parents=True,exist_ok=True)
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}))
def free_port():
    s=socket.socket();s.bind(('127.0.0.1',0));p=s.getsockname()[1];s.close();return p
def wait(fn,seconds=15):
    deadline=time.time()+seconds;last=None
    while time.time()<deadline:
        try:
            result=fn()
            if result:return result
        except Exception as e:last=e
        time.sleep(.1)
    raise AssertionError(f'timed out: {last}')
with tempfile.TemporaryDirectory(prefix='mijie-ui-') as temp:
    temp=Path(temp);port=free_port();debug=free_port()
    business=json.loads((ROOT/'tests/fixtures/business-store.json').read_text(encoding='utf-8'))
    salt='isolated-browser-fixture';password=hashlib.scrypt(b'Test123456',salt=salt.encode(),n=16384,r=8,p=1,dklen=64).hex()
    business['users']=[{'id':id,'email':email,'name':name,'company':'Isolated test','role':'member','isAdmin':admin,'isDemo':False,'createdAt':'2026-01-01T00:00:00Z','emailVerifiedAt':'2026-01-01T00:00:00Z','passwordSalt':salt,'passwordHash':password} for id,email,name,admin in [('browser-member','browser@example.test','Browser member',False),('browser-editor','editor@example.test','Browser editor',True),('browser-reviewer','reviewer@example.test','Browser reviewer',True)]]
    business['providerPublicProfiles']=[{'id':'browser-provider','ownerId':'browser-member','displayName':'Browser provider','headline':'Isolated practice','skills':['research'],'industries':['research'],'published':True}]
    business['demands']=[{'id':'browser-task','buyerId':'browser-member','title':'Browser research task','description':'Isolated public task','status':'matching','category':'project','budget':100,'deadline':'一周内','industryId':'research','tags':['research'],'createdAt':'2026-01-01T00:00:00Z'}]
    (temp/'store.json').write_text(json.dumps(business),encoding='utf-8')
    config=json.loads((ROOT/'config/news-presentation.json').read_text(encoding='utf-8'));a=config['sourceImages'][0]
    content={'contentSchemaVersion':1,'revision':1,'sources':[],'news':[{'id':a['newsId'],'sourceId':'fixture','canonicalUrl':a['canonicalUrl'],'displayTitle':a['originalTitle'],'published':True,'locale':'zh-CN','summary':'Isolated UI article','publishedAt':'2026-10-01T00:00:00Z'}],'models':[],'priceOffers':[],'rankings':[]}
    (temp/'content-store.json').write_text(json.dumps(content),encoding='utf-8')
    env={**os.environ,'PORT':str(port),'DATA_PATH':str(temp/'store.json'),'CONTENT_DATA_PATH':str(temp/'content-store.json'),'NEWS_REFRESH_ENABLED':'0'}
    flags=subprocess.CREATE_NO_WINDOW if os.name=='nt' else 0
    log=open(temp/'server.log','wb')
    server=subprocess.Popen(['node','server.mjs'],cwd=ROOT,env=env,stdout=log,stderr=log,creationflags=flags)
    chrome=None;ws=None
    try:
        base=f'http://127.0.0.1:{port}'
        wait(lambda:opener.open(base+'/api/health',timeout=1).status==200)
        chrome=subprocess.Popen([r'C:\Program Files\Google\Chrome\Application\chrome.exe','--headless=new','--no-proxy-server','--no-first-run','--no-default-browser-check',f'--user-data-dir={temp}/chrome',f'--remote-debugging-port={debug}','about:blank'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,creationflags=flags)
        tabs=wait(lambda:json.load(opener.open(f'http://127.0.0.1:{debug}/json/list',timeout=1)))
        page=next(tab for tab in tabs if tab['type']=='page' and not tab['url'].startswith('chrome-extension:'))
        ws=websocket.create_connection(page['webSocketDebuggerUrl'],suppress_origin=True,timeout=10)
        counter=0
        def cdp(method,params=None):
            global counter
            counter+=1;ident=counter;ws.send(json.dumps({'id':ident,'method':method,'params':params or {}}))
            while True:
                result=json.loads(ws.recv())
                if result.get('method')=='Runtime.exceptionThrown':print('BROWSER ERROR: '+json.dumps(result,ensure_ascii=True),flush=True)
                if result.get('id')==ident:
                    if 'error'in result:raise AssertionError(result['error'])
                    return result.get('result',{})
        def js(expression):
            r=cdp('Runtime.evaluate',{'expression':expression,'returnByValue':True,'awaitPromise':True})
            if 'exceptionDetails'in r:raise AssertionError(r['exceptionDetails'])
            return r['result'].get('value')
        def go(path):
            stamp=str(time.time_ns());path+=('&' if '?'in path else '?')+'uiCheck='+stamp
            cdp('Page.navigate',{'url':base+path})
            try:wait(lambda:js("new URLSearchParams(location.search).get('uiCheck')==='"+stamp+"'&&document.querySelector('#redesign-content')?.dataset.ready==='true'"))
            except Exception:
                print('PAGE: '+str(js('document.body.innerText')).encode('ascii','backslashreplace').decode(),flush=True)
                print('STATE: '+str(js("JSON.stringify({url:location.href,ready:document.readyState,title:document.title,html:document.documentElement.outerHTML.slice(0,800),scripts:[...document.scripts].map(s=>s.src)})")).encode('ascii','backslashreplace').decode(),flush=True)
                raise
        cdp('Page.enable');cdp('Runtime.enable')
        for width,height,label in [(1440,1000,'desktop'),(390,844,'mobile')]:
            cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':height,'deviceScaleFactor':1,'mobile':width<500})
            go('/');assert js("document.querySelector('h1').textContent").find('AI')>=0
            assert js("document.querySelectorAll('#global-nav a').length")==3
            assert js("document.querySelectorAll('.portal-paths article').length")==3
            OUT.joinpath('a1-'+label+'.png').write_bytes(base64.b64decode(cdp('Page.captureScreenshot',{'format':'png','captureBeyondViewport':True})['data']))
            go('/?view=applications&direction=research');assert js("document.querySelector('.application-io')!==null")
            assert js("document.querySelector('#global-nav [aria-current=page]').textContent")=='AI能做什么？'
            assert js('document.documentElement.scrollWidth<=window.innerWidth+2'), 'horizontal overflow'
            go('/?view=info&direction=research');assert js("document.querySelector('#news-direction').value")=='research'
            go('/?view=article&id='+a['newsId']);assert js("document.querySelector('.article-main h1')!==null")
            assert js('document.documentElement.scrollWidth<=window.innerWidth+2'), 'article overflow'
            go('/?view=search&q=NVIDIA');assert js("document.querySelector('#redesign-content h1').textContent")=='搜索'
            assert js("document.querySelector('#redesign-content').textContent.includes('AI 工具')")
            print(label+': home, applications, old news filters and article verified',flush=True)
        go('/?view=article&id='+a['newsId']);wait(lambda:js("!!document.querySelector('[data-comment-action=login]')"))
        js("document.querySelector('[data-comment-action=login]').click()")
        wait(lambda:js("document.querySelector('#auth-modal').open"))
        js("document.querySelector('#login-form [name=email]').value='browser@example.test';document.querySelector('#login-form [name=password]').value='Test123456';document.querySelector('#login-form').requestSubmit()")
        wait(lambda:js("!!document.querySelector('.comment-form textarea')"))
        js("document.querySelector('.comment-form textarea').value='Browser verified comment';document.querySelector('.comment-form textarea').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.comment-form').requestSubmit()")
        wait(lambda:js("document.querySelector('.comment-list')?.textContent.includes('Browser verified comment')"))
        go('/?view=article&id='+a['newsId']);wait(lambda:js("document.querySelector('.comment-list')?.textContent.includes('Browser verified comment')"))
        js("fetch('/api/auth/logout',{method:'POST'}).then(r=>r.json())")
        time.sleep(.2)
        js("document.querySelector('.comment-form textarea').value='Draft after session expiry';document.querySelector('.comment-form textarea').dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('.comment-form').requestSubmit()")
        wait(lambda:js("document.querySelector('#auth-modal').open"))
        js("document.querySelector('#login-form [name=email]').value='browser@example.test';document.querySelector('#login-form [name=password]').value='Test123456';document.querySelector('#login-form').requestSubmit()")
        wait(lambda:js("document.querySelector('.comment-form textarea')?.value==='Draft after session expiry'"))
        for width,height,label in [(1440,1000,'desktop'),(390,844,'mobile')]:
            cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':height,'deviceScaleFactor':1,'mobile':width<500})
            assert js('document.documentElement.scrollWidth<=window.innerWidth+2')
            OUT.joinpath('b-comments-'+label+'.png').write_bytes(base64.b64decode(cdp('Page.captureScreenshot',{'format':'png','captureBeyondViewport':True})['data']))
        print('comments: actual login, submission, reload persistence, desktop/mobile verified',flush=True)
        def login_ui(email,operator=True):
            js("fetch('/api/auth/logout',{method:'POST'}).then(r=>r.json())");go('/')
            js("document.querySelector('#identity-button').click()")
            wait(lambda:js("document.querySelector('#auth-modal').open"))
            js("document.querySelector('#login-form [name=email]').value="+json.dumps(email)+";document.querySelector('#login-form [name=password]').value='Test123456';document.querySelector('#login-form').requestSubmit()")
            wait(lambda:js("!document.querySelector('#auth-modal').open&&document.querySelector('#identity-name').textContent!=='登录 / 注册'"))
            if operator:assert js("!!document.querySelector('#operator-entry')")
        login_ui('editor@example.test');go('/?view=editorial&new=1')
        values={'displayTitle':'Browser original content','capabilityHeadline':'A real isolated workflow','summary':'This isolated summary contains more than twenty characters.','bodyText':'Browser tested published body.','authorName':'Browser editor','rightsNote':'Original isolated test material, not a real client case.'}
        js("(()=>{const f=document.querySelector('#editorial-form'),v="+json.dumps(values)+";for(const [k,val]of Object.entries(v))f.elements[k].value=val;f.requestSubmit();})()")
        wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='1'"))
        cid=js("document.querySelector('#editorial-form').dataset.id")
        legacy=js("fetch('/api/admin/news-localizations/"+cid+"').then(r=>r.json()).then(d=>d.item.legacyId)")
        js("document.querySelector('[data-action=editorial-submit]').click()")
        wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='2'"))
        login_ui('reviewer@example.test');go('/?view=editorial&id='+cid+'&kind=news')
        js("document.querySelector('[data-action=editorial-approve]').click()")
        wait(lambda:js("!!document.querySelector('[data-action=editorial-publish]')"))
        js("document.querySelector('[data-action=editorial-publish]').click()")
        wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='4'"))
        go('/?view=article&id='+legacy);assert js("document.querySelector('.article-main').textContent.includes('Browser tested published body.')")
        assert js("!!document.querySelector('[data-comments-target]')")
        go('/?view=editorial&id='+cid+'&kind=news')
        js("setTimeout(()=>document.querySelector('[data-action=editorial-withdraw]').click(),0);true")
        time.sleep(.2);cdp('Page.handleJavaScriptDialog',{'accept':True})
        wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='5'"))
        go('/?view=article&id='+legacy);assert not js("!!document.querySelector('.article-main')")
        go('/?view=timeline');assert js("!!document.querySelector('#timeline-filters')")
        print('CMS: two real isolated operators created, reviewed, published and withdrew content; timeline empty state verified',flush=True)
        login_ui('editor@example.test');go('/?view=editorial&new=1')
        tutorial={**values,'displayTitle':'Browser tutorial','contentType':'tutorial','task':'Organize research','inputExample':'Browser public input','outputExample':'Browser editable output','stepsText':'Read sources\nReview results','conditions':'Public materials and human review','effectEvidence':'No measured performance claim'}
        js("(()=>{const f=document.querySelector('#editorial-form'),v="+json.dumps(tutorial)+";for(const[k,val]of Object.entries(v))f.elements[k].value=val;f.querySelector('[name=direction][value=research]').checked=true;f.elements.relatedTaskIds.value='browser-task';f.requestSubmit();})()")
        wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='1'"));tid=js("document.querySelector('#editorial-form').dataset.id")
        tutorial_legacy=js("fetch('/api/admin/news-localizations/"+tid+"').then(r=>r.json()).then(d=>d.item.legacyId)")
        js("document.querySelector('[data-action=editorial-submit]').click()");wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='2'"))
        login_ui('reviewer@example.test');go('/?view=editorial&id='+tid+'&kind=news')
        js("document.querySelector('[data-action=editorial-approve]').click()");wait(lambda:js("!!document.querySelector('[data-action=editorial-publish]')"))
        js("document.querySelector('[data-action=editorial-publish]').click()");wait(lambda:js("document.querySelector('#editorial-form')?.dataset.revision==='4'"))
        go('/?view=article&id='+tutorial_legacy);assert js("document.querySelector('.application-io').textContent.includes('Browser public input')")
        wait(lambda:js("document.querySelector('.related-content')?.textContent.includes('Browser research task')"))
        go('/?view=applications&direction=research&contentType=tutorial');assert js("document.querySelector('#redesign-content').textContent.includes('Browser tutorial')")
        login_ui('editor@example.test');go('/?view=editorial&tab=cases')
        case_values={'title':'Browser authorized case','problem':'Known public test input','approach':'Documented test method and conditions','outcome':'Editable output and disclosed limits','consentBasis':'PRIVATE CONSENT: isolated test permission','providerProfileId':'browser-provider','evidenceUrls':'https://example.org/isolated-case'}
        js("(()=>{const f=document.querySelector('#case-editor-form'),v="+json.dumps(case_values)+";for(const[k,val]of Object.entries(v))f.elements[k].value=val;f.querySelector('[name=direction][value=development]').checked=true;f.requestSubmit();})()")
        wait(lambda:js("document.querySelector('#case-editor-form')?.dataset.revision==='1'"));case_id=js("document.querySelector('#case-editor-form').dataset.id")
        js("document.querySelector('[data-action=case-editor-submit]').click()");wait(lambda:js("document.querySelector('#case-editor-form')?.dataset.revision==='2'"))
        login_ui('reviewer@example.test');go('/?view=editorial&tab=cases&caseId='+case_id)
        js("document.querySelector('[data-action=case-editor-approve]').click()");wait(lambda:js("!!document.querySelector('[data-action=case-editor-publish]')"))
        js("document.querySelector('[data-action=case-editor-publish]').click()");wait(lambda:js("document.querySelector('#case-editor-form')?.dataset.revision==='4'"))
        go('/?view=case&id='+case_id);assert js("!!document.querySelector('[data-comments-target]')");assert not js("document.body.textContent.includes('PRIVATE CONSENT')")
        print('applications/cases: structured tutorial, live task link, direction filter and independently reviewed authorized case verified',flush=True)
        login_ui('editor@example.test');go('/?view=community-admin')
        js("(()=>{const f=document.querySelector('#community-invite');f.elements.userId.value='browser-member';f.elements.reason.value='Isolated invited contributor';f.requestSubmit();})()")
        wait(lambda:js("document.querySelector('#redesign-content').textContent.includes('已登记邀请：1')"))
        login_ui('browser@example.test',False);go('/?view=post-editor&contextKind=article&contextId='+tutorial_legacy)
        post_values={'displayTitle':'Browser community experience','bodyText':'A practical experience posted through the actual invited-author interface.','rightsNote':'Original isolated browser material.'}
        js("(()=>{const f=document.querySelector('#post-editor-form'),v="+json.dumps(post_values)+";for(const[k,val]of Object.entries(v))f.elements[k].value=val;f.elements.direction.value='research';f.elements.bodyText.dispatchEvent(new Event('input',{bubbles:true}));})()")
        js("fetch('/api/auth/logout',{method:'POST'}).then(r=>r.json())")
        js("document.querySelector('#post-editor-form').requestSubmit()")
        wait(lambda:js("document.querySelector('#auth-modal').open"))
        js("document.querySelector('#login-form [name=email]').value='browser@example.test';document.querySelector('#login-form [name=password]').value='Test123456';document.querySelector('#login-form').requestSubmit()")
        wait(lambda:js("!document.querySelector('#auth-modal').open&&document.querySelector('#redesign-content').textContent.includes('已恢复本账号')&&document.querySelector('#post-editor-form [name=bodyText]')?.value==='A practical experience posted through the actual invited-author interface.'"))
        assert js("document.querySelector('#redesign-content').textContent.includes('已恢复本账号')")
        js("document.querySelector('#post-editor-form').requestSubmit()")
        wait(lambda:js("!!document.querySelector('[data-action=post-submit]')"));post_id=js("new URLSearchParams(location.search).get('id')")
        js("document.querySelector('[data-action=post-submit]').click()")
        wait(lambda:js("document.querySelector('#redesign-content').textContent.includes('状态：待审核')"))
        login_ui('reviewer@example.test');go('/?view=community-admin')
        js("(()=>{const f=document.querySelector('.community-moderation');f.elements.action.value='approve';f.elements.reason.value='Checked sources and rights';f.requestSubmit();})()")
        wait(lambda:js("!!document.querySelector('.community-moderation option[value=publish]')"))
        js("(()=>{const f=document.querySelector('.community-moderation');f.elements.action.value='publish';f.elements.reason.value='Publish reviewed version';f.requestSubmit();})()")
        wait(lambda:js("document.querySelector('#redesign-content').textContent.includes('已发布')"))
        go('/?view=post&id='+post_id);wait(lambda:js("!!document.querySelector('.comment-form')"))
        js("document.querySelector('.comment-form textarea').value='A question on this practical experience';document.querySelector('.comment-form').requestSubmit()")
        wait(lambda:js("document.querySelector('.comment-list').textContent.includes('A question on this practical experience')"))
        login_ui('editor@example.test');go('/?view=post&id='+post_id)
        wait(lambda:js("!!document.querySelector('[data-comment-action=reply]')"));js("document.querySelector('[data-comment-action=reply]').click()")
        wait(lambda:js("document.querySelector('.comment-reply-context').textContent.includes('回复')"))
        js("document.querySelector('.comment-form textarea').value='A useful reply with observed conditions';document.querySelector('.comment-form').requestSubmit()")
        wait(lambda:js("document.querySelector('.comment-list').textContent.includes('A useful reply with observed conditions')"))
        for width,height,label in [(1440,1000,'desktop'),(390,844,'mobile')]:
            cdp('Emulation.setDeviceMetricsOverride',{'width':width,'height':height,'deviceScaleFactor':1,'mobile':width<500})
            assert js('document.documentElement.scrollWidth<=window.innerWidth+2'),'community horizontal overflow'
            assert js("(()=>{const a=document.querySelector('.global-account').getBoundingClientRect(),b=document.querySelector('.global-brand-slot').getBoundingClientRect();return a.top>=b.bottom||a.bottom<=b.top||a.left>=b.right||a.right<=b.left;})()"),'brand and operator actions overlap'
            OUT.joinpath('e-community-'+label+'.png').write_bytes(base64.b64decode(cdp('Page.captureScreenshot',{'format':'png','captureBeyondViewport':True})['data']))
        login_ui('reviewer@example.test');go('/?view=notifications');assert js("document.querySelector('#redesign-content').textContent.includes('未读 1 条')")
        js("document.querySelector('[data-action=notification-read]').click()")
        wait(lambda:js("document.querySelector('#redesign-content').textContent.includes('未读 0 条')"))
        go('/?view=search&q=Browser%20community');assert js("document.querySelector('#redesign-content').textContent.includes('社区交流 · 1')")
        login_ui('editor@example.test');go('/?view=community-admin')
        js("(()=>{const f=document.querySelector('#community-invite');f.elements.userId.value='browser-member';f.elements.action.value='revoke';f.elements.reason.value='Isolated invitation revoked';f.requestSubmit();})()")
        wait(lambda:js("document.querySelector('#community-invite [name=reason]').value===''"))
        login_ui('browser@example.test',False);go('/?view=my-posts');assert js("document.querySelector('#redesign-content').textContent.includes('当前没有有效发帖邀请')")
        go('/?view=post&id='+post_id);wait(lambda:js("!!document.querySelector('.comment-form')"));assert js("document.querySelector('.rd-prose').textContent.includes('actual invited-author')")
        print('community: invitation, actual author draft, independent review/publication, direct replies, private notifications, grouped search and revocation verified',flush=True)
    finally:
        if ws:ws.close()
        if chrome:chrome.terminate();chrome.wait(timeout=10)
        server.terminate();server.wait(timeout=10);log.close()
