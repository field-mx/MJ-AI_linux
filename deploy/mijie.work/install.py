#!/usr/bin/env python3
"""Root-only, reversible Nginx/domain setup for the existing Mijie service.
No passwords, production database migrations or application-code replacement.
"""
import fcntl, hashlib, json, os, pathlib, pwd, shutil, subprocess, sys, time, urllib.request
from datetime import datetime
from zoneinfo import ZoneInfo
BUNDLE=pathlib.Path(__file__).resolve().parent
APP=pathlib.Path('/home/maxon/workspace/AI_Broker')
USER=pwd.getpwnam('maxon')
UNIT=pathlib.Path(USER.pw_dir)/'.config/systemd/user/ai-broker.service.d/40-mijie-domain.conf'
SITE=pathlib.Path('/etc/nginx/sites-available/mijie.work')
ENABLED=pathlib.Path('/etc/nginx/sites-enabled/mijie.work')
SNIPPET=pathlib.Path('/etc/nginx/snippets/mijie-proxy.conf')
ACME_ROOT=pathlib.Path('/var/lib/mijie-acme')
OPENER=urllib.request.build_opener(urllib.request.ProxyHandler({}))
# Cloudflare browser-integrity checks reject Python's generic default user agent.
OPENER.addheaders=[('User-Agent','Mijie-Deployment-Health/0.16.4')]
def run(*args):return subprocess.check_output(list(args),text=True).strip()
def appctl(*args):return run('runuser','-u',USER.pw_name,'--','env',f'XDG_RUNTIME_DIR=/run/user/{USER.pw_uid}',f'DBUS_SESSION_BUS_ADDRESS=unix:path=/run/user/{USER.pw_uid}/bus','systemctl','--user',*args)
def fetch(url):
 with OPENER.open(url,timeout=5)as r:return r.read()
def wait_health(url='http://127.0.0.1:4173/api/health'):
 for _ in range(40):
  try:
   if json.loads(fetch(url))['ok']:return
  except Exception:time.sleep(.25)
 raise RuntimeError('Application did not become healthy')
def write(target,source,mode=0o644,owner=None):
 target.parent.mkdir(parents=True,exist_ok=True);temp=target.with_name(target.name+'.mijie-tmp');shutil.copyfile(source,temp);temp.chmod(mode)
 if owner:os.chown(temp,*owner)
 os.replace(temp,target)
def hashes(path):return {str(p.relative_to(path)):hashlib.sha256(p.read_bytes()).hexdigest() for p in path.rglob('*')if p.is_file()}
def backup_dir(phase):
 p=pathlib.Path('/var/backups')/('mijie-domain-'+datetime.now(ZoneInfo('Asia/Shanghai')).strftime('%Y%m%d-%H%M%S')+'-'+phase);p.mkdir(mode=0o700);return p
def install_nginx(phase,backup):
 saved={}
 for p in [SNIPPET,SITE,ENABLED]:
  if p.is_symlink():saved[p]=('link',os.readlink(p))
  elif p.exists():
   saved[p]=('file',p.read_bytes(),p.stat().st_mode&0o777);shutil.copy2(p,backup/(p.name+('-enabled'if p==ENABLED else '-previous')))
  else:saved[p]=('missing',)
 try:
  if ENABLED.exists()and not ENABLED.is_symlink():raise RuntimeError('Existing domain enable path is not a symlink')
  write(SNIPPET,BUNDLE/'proxy.conf');write(SITE,BUNDLE/(phase+'.conf'))
  if ENABLED.is_symlink():
   if ENABLED.resolve()!=SITE:raise RuntimeError('Domain symlink points to an unexpected site')
  else:ENABLED.symlink_to(SITE)
  subprocess.run(['nginx','-t'],check=True);run('systemctl','reload','nginx')
 except BaseException:
  restore_nginx(saved);raise
 return saved

def restore_nginx(saved):
 for p,state in saved.items():
  p.unlink(missing_ok=True)
  if state[0]=='link':p.symlink_to(state[1])
  elif state[0]=='file':p.write_bytes(state[1]);p.chmod(state[2])
 subprocess.run(['nginx','-t'],check=True);run('systemctl','reload','nginx')

def restore_origin(previous):
 if (UNIT.read_bytes()if UNIT.exists()else None)==previous:return
 appctl('stop','ai-broker.service')
 if previous is None:UNIT.unlink(missing_ok=True)
 else:
  UNIT.write_bytes(previous);UNIT.chmod(0o600);os.chown(UNIT,USER.pw_uid,USER.pw_gid)
 appctl('daemon-reload');appctl('start','ai-broker.service');wait_health()

def origin(backup):
 backup=pathlib.Path(backup);previous=UNIT.read_bytes()if UNIT.exists()else None
 if previous is not None:(backup/'origin-previous.conf').write_bytes(previous)
 appctl('stop','ai-broker.service')
 try:
  shutil.copytree(APP/'data',backup/'data',symlinks=True)
  protected=hashes(APP/'data')
  if hashes(backup/'data')!=protected:raise RuntimeError('Runtime data backup mismatch')
  UNIT.parent.mkdir(parents=True,exist_ok=True);os.chown(UNIT.parent,USER.pw_uid,USER.pw_gid)
  write(UNIT,BUNDLE/'40-mijie-domain.conf',0o600,(USER.pw_uid,USER.pw_gid))
  if protected!=hashes(APP/'data'):raise RuntimeError('Application data changed during origin setup')
  appctl('daemon-reload');appctl('start','ai-broker.service');wait_health()
  pid=appctl('show','ai-broker.service','-p','MainPID','--value')
  env=dict(x.split(b'=',1)for x in pathlib.Path('/proc',pid,'environ').read_bytes().split(b'\0')if b'='in x)
  assert env.get(b'PUBLIC_SITE_URL')==b'https://mijie.work'and env.get(b'COOKIE_SECURE')==b'1','HTTPS origin settings not active'
  with OPENER.open('https://mijie.work/',timeout=8)as response:
   cookies=response.headers.get_all('Set-Cookie')or[]
   assert any('Secure'in c and 'HttpOnly'in c for c in cookies),'Secure cookies missing'
  (backup/'app-origin-result.json').write_text(json.dumps({'status':'active','origin':'https://mijie.work','secureCookies':True,'runtimeDataUnchangedDuringSetup':True}))
 except BaseException:
  appctl('stop','ai-broker.service')
  if previous is None:UNIT.unlink(missing_ok=True)
  else:UNIT.write_bytes(previous);UNIT.chmod(0o600);os.chown(UNIT,USER.pw_uid,USER.pw_gid)
  appctl('daemon-reload');appctl('start','ai-broker.service');raise

def main():
 if os.geteuid()!=0:raise SystemExit('Run this installer through the authorized administrator account.')
 if sys.argv[1]=='--origin':origin(sys.argv[2]);return
 phase=sys.argv[1].removeprefix('--');assert phase in ['http','https']
 lock=open('/run/lock/mijie-domain.lock','a');fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 app_lock=open(APP.parent/'.runtime/ai-broker-deploy.lock','a');fcntl.flock(app_lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 backup=backup_dir(phase)
 if phase=='http':
  (ACME_ROOT/'.well-known/acme-challenge').mkdir(parents=True,exist_ok=True)
  if SITE.exists()and 'ssl_certificate'in SITE.read_text():print('Existing HTTPS domain config preserved.');return
 else:
  for p in ['/etc/letsencrypt/live/mijie.work/fullchain.pem','/etc/letsencrypt/live/mijie.work/privkey.pem']:
   if not pathlib.Path(p).exists():raise RuntimeError('A real certificate must be issued before HTTPS setup')
  for option,value in [('-checkhost','mijie.work'),('-checkhost','www.mijie.work'),('-checkend','86400')]:
   subprocess.run(['openssl','x509','-in','/etc/letsencrypt/live/mijie.work/fullchain.pem','-noout',option,value],check=True)
 previous=UNIT.read_bytes()if UNIT.exists()else None
 active=[];saved=None
 try:
  saved=install_nginx(phase,backup)
  if phase=='http':
   wait_health('http://mijie.work/api/health');print(json.dumps({'status':'http-connected','backup':str(backup)}));return
  # Nginx reload is asynchronous. Verify real TLS before changing the origin.
  wait_health('https://mijie.work/api/health')
  timers=[line.split()[0]for line in appctl('list-units','--all','--plain','--no-legend','ai-broker*.timer').splitlines()if line.strip()]
  active=[t for t in timers if appctl('show',t,'-p','ActiveState','--value')=='active']
  for t in active:appctl('stop',t)
  code="import {withContentJobLock} from '/home/maxon/workspace/AI_Broker/server/storage/content-job-lock.mjs';import{execFileSync}from'node:child_process';await withContentJobLock('/home/maxon/workspace/AI_Broker/data/content-store.json',async()=>{execFileSync('python3',process.argv.slice(1),{stdio:'inherit'});});"
  subprocess.run([str(APP.parent/'.runtime/node-v24.21.0-linux-x64/bin/node'),'--input-type=module','-e',code,str(BUNDLE/'install.py'),'--origin',str(backup)],check=True)
  hook=pathlib.Path('/etc/letsencrypt/renewal-hooks/deploy/mijie-nginx-reload.sh');hook.parent.mkdir(parents=True,exist_ok=True);hook.write_text('#!/bin/sh\nset -eu\n/usr/sbin/nginx -t\n/bin/systemctl reload nginx\n');hook.chmod(0o700)
  run('systemctl','enable','--now','certbot.timer')
 except BaseException:
  # Roll code settings back, never replace runtime data after a live restart.
  try:restore_origin(previous)
  finally:
   if saved is not None:restore_nginx(saved)
  raise
 finally:
  for t in active:appctl('start',t)
 result={'status':'https-connected','origin':'https://mijie.work','backup':str(backup),'activeTimersRestored':active,'renewalTimer':run('systemctl','is-active','certbot.timer')}
 (backup/'result.json').write_text(json.dumps(result,indent=2));print(json.dumps(result))
if __name__=='__main__':main()
