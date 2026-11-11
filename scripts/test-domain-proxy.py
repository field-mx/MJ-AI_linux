from pathlib import Path
import subprocess,tempfile,socket,json,shutil
bundle=Path(__file__).resolve().parents[1]/'deploy/mijie.work';temp=Path(tempfile.mkdtemp(prefix='mijie-domain-check-'))
def port():
 s=socket.socket();s.bind(('127.0.0.1',0));n=s.getsockname()[1];s.close();return n
http,https=port(),port()
key=temp/'test.key';cert=temp/'test.crt'
subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=mijie.work','-addext','subjectAltName=DNS:mijie.work,DNS:www.mijie.work','-keyout',str(key),'-out',str(cert)],check=True,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL);key.chmod(0o600)
challenge=temp/'acme/.well-known/acme-challenge';challenge.mkdir(parents=True);(challenge/'preflight').write_text('domain-preflight')
for phase in ['http','https']:
 config=(bundle/(phase+'.conf')).read_text().replace('listen 80;',f'listen 127.0.0.1:{http};').replace('listen [::]:80;','').replace('listen 443 ssl;',f'listen 127.0.0.1:{https} ssl;').replace('listen [::]:443 ssl;','').replace('/etc/nginx/snippets/mijie-proxy.conf',str(bundle/'proxy.conf')).replace('/var/lib/mijie-acme',str(temp/'acme')).replace('/etc/letsencrypt/live/mijie.work/fullchain.pem',str(cert)).replace('/etc/letsencrypt/live/mijie.work/privkey.pem',str(key))
 full=f'pid {temp}/nginx.pid; error_log {temp}/error.log; events {{}} http {{ access_log off; client_body_temp_path {temp}/body; proxy_temp_path {temp}/proxy; '+config+' }'
 path=temp/'nginx.conf';path.write_text(full)
 subprocess.run(['nginx','-t','-p',str(temp),' -c'.strip(),str(path)],check=True,capture_output=True)
 subprocess.run(['nginx','-p',str(temp),'-c',str(path)],check=True,capture_output=True)
 try:
  def get(url,host,port,headers=False):
   cmd=['curl','--noproxy','*','--silent','--show-error','--max-time','8','--resolve',f'{host}:{port}:127.0.0.1','--cacert',str(cert)]
   if headers:cmd+=['-I']
   return subprocess.check_output(cmd+[url],text=True)
  for route in ['/api\\server/status', '/server-control\\', '/api/server\\status']:
   assert '400' in get((f'http://mijie.work:{http}' if phase=='http' else f'https://mijie.work:{https}')+route,'mijie.work',http if phase=='http' else https,True).splitlines()[0],route
  if phase=='http':
   health=json.loads(get(f'http://mijie.work:{http}/api/health','mijie.work',http));assert health['ok']
   for route in ['/server-control','/api/server/status','/api/server/%73tatus','//api//server/status']:
    assert '404' in get(f'http://mijie.work:{http}'+route,'mijie.work',http,True).splitlines()[0],route
  else:
   health=json.loads(get(f'https://mijie.work:{https}/api/health','mijie.work',https));assert health['ok']
   for route in ['/server-control','/api/server/status']:
    assert '404' in get(f'https://mijie.work:{https}'+route,'mijie.work',https,True).splitlines()[0]
   assert 'https://mijie.work/?view=rankings' in get(f'https://www.mijie.work:{https}/?view=rankings','www.mijie.work',https,True)
   assert 'https://mijie.work/?view=market' in get(f'http://mijie.work:{http}/?view=market','mijie.work',http,True)
   assert '觅解 AI' in get(f'https://mijie.work:{https}/','mijie.work',https)
  assert get(f'http://mijie.work:{http}/.well-known/acme-challenge/preflight','mijie.work',http)=='domain-preflight'
  print(json.dumps({'phase':phase,'syntax':'passed','proxyHealth':'passed','localControlBlocked':'passed','challenge':'passed','verifiedTLS':phase=='https'}),flush=True)
 finally:subprocess.run(['nginx','-p',str(temp),'-c',str(path),'-s','quit'],check=True,capture_output=True)
print('test_directory',temp)
