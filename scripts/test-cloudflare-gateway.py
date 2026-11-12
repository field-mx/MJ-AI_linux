"""Test private Tunnel gateway using isolated Nginx and a disposable echo origin."""
import http.server,json,socket,subprocess,tempfile,threading,urllib.request,urllib.error
from pathlib import Path
root=Path(__file__).resolve().parents[1]
class Origin(http.server.BaseHTTPRequestHandler):
 def do_GET(self):
  body=json.dumps({'client':self.headers.get('X-Real-IP'),'forwarded':self.headers.get('X-Forwarded-For'),'scheme':self.headers.get('X-Forwarded-Proto')}).encode()
  self.send_response(200);self.send_header('Content-Type','application/json');self.end_headers();self.wfile.write(body)
 def log_message(self,*args):pass
class NoRedirect(urllib.request.HTTPRedirectHandler):
 def redirect_request(self,*args):return None
origin=http.server.ThreadingHTTPServer(('127.0.0.1',0),Origin)
threading.Thread(target=origin.serve_forever,daemon=True).start()
probe=socket.socket();probe.bind(('127.0.0.1',0));port=probe.getsockname()[1];probe.close()
try:
 with tempfile.TemporaryDirectory(prefix='mijie-cf-gateway-')as tmp:
  temp=Path(tmp);snippet=temp/'proxy.conf'
  snippet.write_text((root/'deploy/mijie.work/proxy.conf').read_text().replace('127.0.0.1:4173',f'127.0.0.1:{origin.server_port}').replace('X-Forwarded-Proto $scheme','X-Forwarded-Proto https'))
  gateway=(root/'deploy/mijie.work/cloudflare/gateway.conf').read_text().replace('127.0.0.1:4180',f'127.0.0.1:{port}').replace('/etc/nginx/snippets/mijie-tunnel-proxy.conf',str(snippet))
  conf=temp/'nginx.conf';conf.write_text(f'pid {temp}/nginx.pid; error_log {temp}/error.log; events {{}} http {{ access_log off; client_body_temp_path {temp}/body; proxy_temp_path {temp}/proxy; '+gateway+' }')
  subprocess.run(['nginx','-t','-p',tmp,'-c',str(conf)],check=True,capture_output=True)
  subprocess.run(['nginx','-p',tmp,'-c',str(conf)],check=True,capture_output=True)
  try:
   opener=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
   def request(path='/',host='mijie.work',proto='https',ip='203.0.113.9'):
    headers={'Host':host,'X-Forwarded-Proto':proto,'CF-Connecting-IP':ip,'X-Real-IP':'192.0.2.99','X-Forwarded-For':'192.0.2.99'}
    req=urllib.request.Request(f'http://127.0.0.1:{port}'+path,headers=headers)
    try:return opener.open(req,timeout=5)
    except urllib.error.HTTPError as response:return response
   for ip in ['203.0.113.9','2001:db8::9']:
    with request(ip=ip)as response:
     assert response.status==200
     assert json.load(response)=={'client':ip,'forwarded':ip,'scheme':'https'}
   for path,expected in [('/api/server/status',404),('/server-control',404),('/api\\server/status',400),('/.git/config',404)]:
    with request(path)as response:assert response.status==expected,(path,response.status)
   for host,proto in [('www.mijie.work','https'),('mijie.work','http')]:
    with request('/?view=rankings',host=host,proto=proto)as response:
     assert response.status==308;assert response.headers['Location']=='https://mijie.work/?view=rankings'
   with request(host='unexpected.example')as response:assert response.status==404
   print(json.dumps({'passed':True,'trustedClientIPv4IPv6':True,'spoofedHeadersOverwritten':True,'localControlsBlocked':True,'canonicalHTTPSRedirect':True,'unknownHostBlocked':True}))
  finally:subprocess.run(['nginx','-p',tmp,'-c',str(conf),'-s','quit'],check=True,capture_output=True)
finally:origin.shutdown();origin.server_close()
