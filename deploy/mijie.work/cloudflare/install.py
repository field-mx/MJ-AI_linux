#!/usr/bin/env python3
"""Install the private tunnel gateway or safely enable the HTTPS application origin."""
import fcntl, importlib.util, json, os, pathlib, subprocess, sys, tempfile, urllib.request

BUNDLE = pathlib.Path(__file__).resolve().parent
spec = importlib.util.spec_from_file_location('mijie_domain', BUNDLE.parent / 'install.py')
domain = importlib.util.module_from_spec(spec)
spec.loader.exec_module(domain)

def gateway():
    backup = domain.backup_dir('tunnel-gateway')
    domain.SITE = pathlib.Path('/etc/nginx/sites-available/mijie-tunnel')
    domain.ENABLED = pathlib.Path('/etc/nginx/sites-enabled/mijie-tunnel')
    domain.SNIPPET = pathlib.Path('/etc/nginx/snippets/mijie-tunnel-proxy.conf')
    with tempfile.TemporaryDirectory(prefix='mijie-tunnel-install-') as temporary:
        source = pathlib.Path(temporary)
        proxy = (BUNDLE.parent / 'proxy.conf').read_text()
        assert proxy.count('X-Forwarded-Proto $scheme;') == 1
        (source / 'proxy.conf').write_text(proxy.replace('X-Forwarded-Proto $scheme;', 'X-Forwarded-Proto https;'))
        (source / 'http.conf').write_text((BUNDLE / 'gateway.conf').read_text())
        domain.BUNDLE = source
        saved = domain.install_nginx('http', backup)
    try:
        request = urllib.request.Request('http://127.0.0.1:4180/api/health', headers={
            'Host': 'mijie.work', 'X-Forwarded-Proto': 'https', 'CF-Connecting-IP': '127.0.0.1'})
        # A reload returns before new workers serve traffic.
        import time
        for _ in range(40):
            try:
                with domain.OPENER.open(request, timeout=3) as response:
                    assert json.load(response)['ok']
                break
            except Exception:
                time.sleep(.25)
        else:
            raise RuntimeError('Private tunnel gateway did not become healthy')
        manifest = {str(path): list(state[:1]) + [
            value.decode() if isinstance(value, bytes) else value for value in state[1:]
        ] for path, state in saved.items()}
        (backup / 'previous-gateway.json').write_text(json.dumps(manifest, indent=2))
        print(json.dumps({'gateway': 'healthy', 'listen': '127.0.0.1:4180', 'backup': str(backup)}))
    except BaseException:
        domain.restore_nginx(saved)
        raise

def enable_origin():
    # Require trusted public TLS before changing cookies or restarting the application.
    domain.wait_health('https://mijie.work/api/health')
    backup = domain.backup_dir('tunnel-origin')
    previous = domain.UNIT.read_bytes() if domain.UNIT.exists() else None
    timers = [line.split()[0] for line in domain.appctl(
        'list-units', '--all', '--plain', '--no-legend', 'ai-broker*.timer').splitlines() if line.strip()]
    active = [timer for timer in timers if domain.appctl('show', timer, '-p', 'ActiveState', '--value') == 'active']
    try:
        for timer in active:
            domain.appctl('stop', timer)
        code = "import{withContentJobLock}from'/home/maxon/workspace/AI_Broker/server/storage/content-job-lock.mjs';import{execFileSync}from'node:child_process';await withContentJobLock('/home/maxon/workspace/AI_Broker/data/content-store.json',async()=>{execFileSync('python3',process.argv.slice(1),{stdio:'inherit'});});"
        subprocess.run([str(domain.APP.parent / '.runtime/node-v24.21.0-linux-x64/bin/node'),
                        '--input-type=module', '-e', code, str(BUNDLE.parent / 'install.py'),
                        '--origin', str(backup)], check=True)
        print(json.dumps({'origin': 'https://mijie.work', 'secureCookies': True, 'backup': str(backup)}))
    except BaseException:
        domain.restore_origin(previous)
        raise
    finally:
        for timer in active:
            domain.appctl('start', timer)

def main():
    if os.geteuid() != 0:
        raise SystemExit('Run through the authorized administrator account.')
    if len(sys.argv) != 2 or sys.argv[1] not in ['--gateway', '--origin']:
        raise SystemExit('Usage: install.py --gateway | --origin')
    with open('/run/lock/mijie-domain.lock', 'a') as lock, open(
            domain.APP.parent / '.runtime/ai-broker-deploy.lock', 'a') as app_lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        fcntl.flock(app_lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        (gateway if sys.argv[1] == '--gateway' else enable_origin)()

if __name__ == '__main__':
    main()
