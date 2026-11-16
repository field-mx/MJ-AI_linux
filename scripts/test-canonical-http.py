"""Verify the proposed IP/HTTP redirect in a disposable, unprivileged Nginx."""
import json,socket,subprocess,tempfile,urllib.request,urllib.error
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
with tempfile.TemporaryDirectory(prefix='mijie-canonical-http-') as directory:
    temp=Path(directory);sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
    challenge=temp/'acme/.well-known/acme-challenge';challenge.mkdir(parents=True);(challenge/'probe').write_text('preflight')
    body=(ROOT/'deploy/mijie.work/canonical-http.conf').read_text().replace('listen 80;',f'listen 127.0.0.1:{port};').replace('listen [::]:80;','').replace('/var/lib/mijie-acme',str(temp/'acme'))
    conf=temp/'nginx.conf';conf.write_text(f'pid {temp}/nginx.pid; error_log {temp}/error.log; events {{}} http {{ access_log off; client_body_temp_path {temp}/body; proxy_temp_path {temp}/proxy; '+body+' }')
    subprocess.run(['nginx','-t','-p',directory,'-c',str(conf)],check=True,capture_output=True)
    subprocess.run(['nginx','-p',directory,'-c',str(conf)],check=True,capture_output=True)
    try:
        for host in ['166.111.53.150','mijie.work','www.mijie.work']:
            request=urllib.request.Request(f'http://127.0.0.1:{port}/?view=info&q=AI%20example',headers={'Host':host})
            try:response=opener.open(request,timeout=5)
            except urllib.error.HTTPError as result:response=result
            with response:assert response.code==308 and response.headers['Location']=='https://mijie.work/?view=info&q=AI%20example'
        with opener.open(urllib.request.Request(f'http://127.0.0.1:{port}/.well-known/acme-challenge/probe',headers={'Host':'mijie.work'}),timeout=5) as response:assert response.read()==b'preflight'
        print(json.dumps({'passed':True,'ipRedirect':True,'domainRedirect':True,'wwwRedirect':True,'pathQueryPreserved':True,'acmePreserved':True}))
    finally:subprocess.run(['nginx','-p',directory,'-c',str(conf),'-s','quit'],check=True,capture_output=True)
