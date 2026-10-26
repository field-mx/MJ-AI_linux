"""Read-only guest smoke check + exact-viewport screenshots of a running site."""
import base64
import importlib.util
import json
from pathlib import Path
import subprocess
import tempfile
import sys

spec=importlib.util.spec_from_file_location('legacy_ui',Path(__file__).with_name('test-ui-regressions.py'))
ui=importlib.util.module_from_spec(spec);spec.loader.exec_module(ui)
base=sys.argv[1] if len(sys.argv)>1 else 'http://127.0.0.1:4173'
output=Path(sys.argv[2] if len(sys.argv)>2 else 'docs/redesign/2026-10-22-ai-community-marketplace/screenshots')
output.mkdir(parents=True,exist_ok=True)
with tempfile.TemporaryDirectory(prefix='live-readonly-',dir=ui.ROOT/'data') as scratch:
    port=ui.free_port();driver=f'http://127.0.0.1:{port}';session=None
    with open(Path(scratch)/'driver.log','w') as log:
        process=subprocess.Popen(['geckodriver','--host','127.0.0.1','--port',str(port),'--websocket-port',str(ui.free_port()),'--profile-root',scratch],stdout=log,stderr=log)
        try:
            ui.wait_for(lambda:ui.request(driver+'/status').get('ready'))
            browser=ui.request(driver+'/session','POST',{'capabilities':{'alwaysMatch':{'browserName':'firefox','webSocketUrl':True,'moz:firefoxOptions':{'args':['-headless']}}}})
            session=driver+'/session/'+browser['sessionId'];bidi=browser['capabilities']['webSocketUrl']
            js=lambda code:ui.request(session+'/execute/sync','POST',{'script':code,'args':[]})
            checks=[]
            shots=[(v,w,v) for v,w in [('info',375),('info',768),('info',1024),('info',1440),('market',1440),('models',1440),('rankings',1440)]]
            if '--rankings' in sys.argv:
                shots=[('rankings',w,'rankings') for w in (375,768,1024,1440)]+[('rankings&sources=livebench&chart='+chart,1440,'rankings-'+chart) for chart in ('capability','cost')]
            for view,width,shotname in shots:
                ui.bidi_command(bidi,[('browsingContext.getTree',{}),('browsingContext.setViewport',lambda rows:{'context':rows[0]['contexts'][0]['context'],'viewport':{'width':width,'height':1000},'devicePixelRatio':1})])
                ui.request(session+'/url','POST',{'url':base+'/?view='+view})
                ui.wait_for(lambda:js("return document.querySelector('#redesign-content')?.dataset.ready === 'true'"))
                assert js('return innerWidth')==width
                assert js('return document.documentElement.scrollWidth')<=width+1
                assert not js("return document.querySelector('#auth-modal').open")
                assert js("return document.querySelectorAll('#floating-actions [data-action]').length")==3
                if '--rankings' in sys.argv:
                    assert js("return document.querySelectorAll('svg.ranking-chart').length")>0
                    if 'chart=' in view:js("document.querySelector('.ranking-source-card').scrollIntoView({block:'start'})")
                screenshot=ui.request(session+'/screenshot')
                (output/f'{shotname}-{width}.png').write_bytes(base64.b64decode(screenshot))
                checks.append({'view':view,'innerWidth':width,'ok':True})
            counts={key:ui.request(base+'/api/public/'+key).get('total') for key in ['news','models','tasks']}
            report={'baseUrl':base,'checks':checks,'publicCounts':counts,'health':ui.request(base+'/api/health')}
            # Guest-only browser and GET requests: never creates a task, account or order.
            (output/'live-check.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
            print(json.dumps(report,ensure_ascii=False,indent=2))
        finally:
            if session:
                try:ui.request(session,'DELETE')
                except Exception:pass
            process.terminate();process.wait(timeout=10)
