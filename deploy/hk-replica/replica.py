"""One-way snapshot transport. Never open production DBs for writing."""
import hashlib, json, os, shutil, sqlite3, subprocess, sys, tempfile, time
from pathlib import Path

os.umask(0o077)
ROOT = Path('/opt/mijie-standby')
PRIMARY = Path('/opt/mijie')
KEYS = Path.home()/'.local/share/mijie-replica'
PARTS = ('app','data','config')

def require(ok):
    if not ok:
        raise RuntimeError('snapshot validation failed')

def files(root):
    for part in PARTS:
        require((root/part).is_dir() and not (root/part).is_symlink())
        for p in sorted((root/part).rglob('*')):
            require(not p.is_symlink())
            if not p.is_dir():
                require(p.is_file())
                yield p

def hashes(root):
    out = {}
    for p in files(root):
        with p.open('rb') as f:
            out[str(p.relative_to(root))] = hashlib.file_digest(f,'sha256').hexdigest()
    return out

def check(root):
    for name in ('store.json','content-store.json'):
        require(isinstance(json.loads((root/'data'/name).read_bytes()),dict))
    for name in ('trades','events','easywrite'):
        p = root/'data'/(name+'.sqlite')
        con = sqlite3.connect(p.as_uri()+'?mode=ro&immutable=1',uri=True)
        try:
            require(con.execute('pragma quick_check').fetchall()==[('ok',)])
        finally:
            con.close()
    require((root/'config/.env').stat().st_size > 0)
    return json.loads((root/'app/dist/build-manifest.json').read_bytes())['buildId']

def git(*args):
    return subprocess.check_output(['git','--no-optional-locks','-C',PRIMARY/'app',*args],text=True).strip()

def export(dest):
    commit = git('rev-parse','HEAD')
    require(not git('status','--porcelain'))
    for part in PARTS:
        flags = ['--exclude=/.git','--exclude=node_modules'] if part=='app' else []
        if part=='data':
            flags += ['--exclude=/*.sqlite'+suffix for suffix in ('','-wal','-shm','-journal')]
        subprocess.run(['rsync','-rlt',*flags,str(PRIMARY/part)+'/',dest/part],check=True)
    for p in (PRIMARY/'data').glob('*.sqlite'):
        src = sqlite3.connect(p.as_uri()+'?mode=ro',uri=True)
        db = sqlite3.connect(dest/'data'/p.name)
        try:
            src.backup(db,pages=128,sleep=.1)
            db.execute('pragma journal_mode=delete')
        finally:
            db.close()
            src.close()
    build = check(dest)
    require(commit==git('rev-parse','HEAD') and not git('status','--porcelain'))
    manifest = dict(stamp=time.time_ns(),commit=commit,build=build,files=hashes(dest))
    (dest/'manifest.json').write_text(json.dumps(manifest,sort_keys=True))

def push():
    for stale in KEYS.glob('pending-*'):
        if stale.is_dir() and time.time()-stale.stat().st_mtime>3600:
            shutil.rmtree(stale)
    require(shutil.disk_usage(KEYS).free > 4*1024**3)
    with tempfile.TemporaryDirectory(dir=KEYS,prefix='pending-') as tmp:
        export(Path(tmp))
        subprocess.run(['ssh-keygen','-Y','sign','-f',KEYS/'signer','-n','mijie',Path(tmp)/'manifest.json'],check=True)
        ssh = f'ssh -i {KEYS}/id -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile={KEYS}/known_hosts -o ConnectTimeout=15'
        subprocess.run(['rsync','-rtc','--delete-delay','--delay-updates','--bwlimit=4096','--timeout=120','-e',ssh,tmp+'/','azureuser@20.255.45.158:./'],check=True)

def link(name,dest):
    tmp = ROOT/(name+'.next')
    tmp.unlink(missing_ok=True)
    tmp.symlink_to(dest)
    tmp.replace(ROOT/name)

def receive():
    incoming = ROOT/'incoming'
    manifest = incoming/'manifest.json'
    if not manifest.is_file():
        return
    require(not manifest.is_symlink())
    raw = manifest.read_bytes()
    signature = incoming/'manifest.json.sig'
    require(not signature.is_symlink())
    subprocess.run(['ssh-keygen','-Y','verify','-f','/etc/mijie-replica.signers','-I','primary','-n','mijie','-s',signature],input=raw,check=True,stdout=subprocess.DEVNULL)
    meta = json.loads(raw)
    stamp = str(int(meta['stamp']))
    snap = ROOT/('snapshot-'+stamp)
    if (ROOT/'current').exists():
        last = (ROOT/'current').resolve()
        if last==snap:
            return
        require(int(stamp)>int(last.name.split('-')[1]))
    require(shutil.disk_usage(ROOT).free > 3*1024**3)
    for stale in ROOT.glob('pending-*'):
        if stale.is_dir() and time.time()-stale.stat().st_mtime>3600:
            shutil.rmtree(stale)
    with tempfile.TemporaryDirectory(dir=ROOT,prefix='pending-') as tmp:
        stage = Path(tmp)/'copy'
        stage.mkdir()
        for part in PARTS:
            require(not (incoming/part).is_symlink())
            shutil.copytree(incoming/part,stage/part,symlinks=True)
        require(hashes(stage)==meta['files'] and check(stage)==meta['build'])
        (stage/'manifest.json').write_bytes(raw)
        shutil.copyfile(signature,stage/'manifest.json.sig')
        (stage/'config/.env').chmod(0o600)
        run = Path(tmp)/'runtime'
        run.mkdir()
        for part in ('app','data'):
            shutil.copytree(stage/part,run/part)
        subprocess.run(['/usr/local/lib/mijie-replica/probe.sh',run],check=True)
        live = ROOT/('runtime-'+stamp)
        if not snap.exists():
            stage.rename(snap)
        else:
            require(hashes(snap)==meta['files'])
        require(not live.exists())
        run.rename(live)
        link('live',live)
        link('current',snap)
        (ROOT/'refresh').touch()
    print('validated',stamp,meta['commit'],meta['build'],len(meta['files']))
    for prefix in ('snapshot-','runtime-'):
        for old in sorted(ROOT.glob(prefix+'[0-9]*'),reverse=True)[3:]:
            if old not in (snap,live) and old.name[len(prefix):].isdigit():
                shutil.rmtree(old)

if __name__=='__main__':
    {'push':push,'receive':receive}[sys.argv[1]]()
