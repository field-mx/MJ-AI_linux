#!/usr/bin/env python3
"""Apply the portal's IPv4/HTTP redirect with a verified backup and automatic rollback."""
from pathlib import Path
from datetime import datetime
from zoneinfo import ZoneInfo
import argparse, fcntl, hashlib, json, os, shutil, subprocess, time, urllib.request, urllib.error

BUNDLE=Path(__file__).resolve().parent
ROOT=BUNDLE.parents[1]
TARGET=Path('/etc/nginx/sites-available/mijie.work')
ENABLED=Path('/etc/nginx/sites-enabled/mijie.work')
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({}),NoRedirect())
def probe():
    for host in ['166.111.53.150','mijie.work','www.mijie.work']:
        url='http://127.0.0.1/?view=info&q=AI%20example'
        request=urllib.request.Request(url,headers={'Host':host,'User-Agent':'Mijie-Deployment-Health'})
        try:response=OPENER.open(request,timeout=5)
        except urllib.error.HTTPError as result:response=result
        with response:
            assert response.code==308 and response.headers.get('Location')=='https://mijie.work/?view=info&q=AI%20example'
    with OPENER.open(urllib.request.Request('https://mijie.work/api/health',headers={'User-Agent':'Mijie-Deployment-Health'}),timeout=10) as response:
        assert json.load(response)['ok']
def apply():
    if os.geteuid()!=0:raise SystemExit('This step needs server administrator authentication. Run this script with sudo --apply in the server terminal.')
    assert ENABLED.resolve()==TARGET and TARGET.is_file(),'Unexpected existing portal vhost'
    previous=TARGET.read_bytes()
    assert b'server_name mijie.work www.mijie.work' in previous,'Refusing to replace an unrelated vhost'
    proposed=(BUNDLE/'canonical-http.conf').read_bytes()
    if previous==proposed:
        probe();print(json.dumps({'status':'already-applied','canonical':'https://mijie.work'}));return
    backup=Path('/var/backups')/('mijie-canonical-http-'+datetime.now(ZoneInfo('Asia/Shanghai')).strftime('%Y%m%d-%H%M%S'))
    backup.mkdir(mode=0o700)
    shutil.copy2(TARGET,backup/'mijie.work.conf')
    assert (backup/'mijie.work.conf').read_bytes()==previous
    metadata={'target':str(TARGET),'backup':str(backup),'previousSha256':hashlib.sha256(previous).hexdigest(),'proposedSha256':hashlib.sha256(proposed).hexdigest()}
    (backup/'manifest.json').write_text(json.dumps(metadata,indent=2))
    try:
        TARGET.write_bytes(proposed)
        subprocess.run(['nginx','-t'],check=True)
        subprocess.run(['systemctl','reload','nginx'],check=True)
        error=None
        for _ in range(30):
            try:probe();error=None;break
            except Exception as problem:error=problem;time.sleep(.2)
        if error:raise error
        print(json.dumps({'status':'applied','canonical':'https://mijie.work',**metadata}))
    except BaseException:
        TARGET.write_bytes(previous)
        subprocess.run(['nginx','-t'],check=True)
        subprocess.run(['systemctl','reload','nginx'],check=True)
        raise
if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--apply',action='store_true',required=True);parser.parse_args()
    if os.geteuid()!=0:raise SystemExit('This step needs server administrator authentication. Run this script with sudo --apply in the server terminal.')
    with open('/run/lock/mijie-domain.lock','a') as domain_lock,open(ROOT.parent/'.runtime/ai-broker-deploy.lock','a') as app_lock:
        fcntl.flock(domain_lock,fcntl.LOCK_EX|fcntl.LOCK_NB);fcntl.flock(app_lock,fcntl.LOCK_EX|fcntl.LOCK_NB);apply()
