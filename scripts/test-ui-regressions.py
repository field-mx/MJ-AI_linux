"""Browser regressions using Firefox/geckodriver and only Python's standard library.

Runs against disposable data; registration email endpoints are intercepted in the
browser so no verification mail is sent. Pass NODE_BINARY to select Node.js.
"""
import json
import os
from pathlib import Path
import shutil
import socket
import base64
import struct
import subprocess
import tempfile
import time
import unittest
from urllib.error import HTTPError, URLError
from urllib.request import Request, build_opener, ProxyHandler
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
HTTP = build_opener(ProxyHandler({}))


def request(url, method="GET", body=None):
    data = None if body is None else json.dumps(body).encode()
    req = Request(url, data=data, method=method, headers={"Content-Type": "application/json"})
    try:
        with HTTP.open(req, timeout=40) as response:
            payload = json.load(response)
    except HTTPError as error:
        raise RuntimeError(error.read().decode()) from error
    value = payload.get("value", payload)
    if isinstance(value, dict) and value.get("error"):
        raise RuntimeError(value)
    return value


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]

def bidi_command(url, commands):
    """Small stdlib WebSocket client for exact CSS viewport sizes via WebDriver BiDi."""
    endpoint=urlparse(url)
    with socket.create_connection((endpoint.hostname,endpoint.port),timeout=10) as sock:
        key=base64.b64encode(os.urandom(16)).decode()
        sock.sendall((f'GET {endpoint.path} HTTP/1.1\r\nHost: {endpoint.netloc}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
        stream=sock.makefile('rb')
        assert b'101' in stream.readline(), 'BiDi upgrade failed'
        while stream.readline() not in (b'\r\n',b''): pass
        results=[]
        for index,(method,params) in enumerate(commands,1):
            params=params(results) if callable(params) else params
            payload=json.dumps({'id':index,'method':method,'params':params}).encode();mask=os.urandom(4)
            size=len(payload);header=bytes([0x81,0x80|size]) if size<126 else bytes([0x81,0xfe])+struct.pack('!H',size)
            sock.sendall(header+mask+bytes(b^mask[i%4] for i,b in enumerate(payload)))
            while True:
                first=stream.read(2)
                if len(first)!=2: raise RuntimeError('BiDi closed unexpectedly')
                size=first[1]&127
                if size==126:size=struct.unpack('!H',stream.read(2))[0]
                elif size==127:size=struct.unpack('!Q',stream.read(8))[0]
                data=stream.read(size)
                if first[0]&15!=1: continue
                message=json.loads(data)
                if message.get('id')==index:
                    if message.get('type')=='error':raise RuntimeError(message)
                    results.append(message['result']);break
        return results


def wait_for(check, timeout=20):
    deadline = time.monotonic() + timeout
    while True:
        try:
            value = check()
            if value:
                return value
        except (URLError, RuntimeError, OSError):
            pass
        if time.monotonic() >= deadline:
            raise AssertionError("Timed out waiting for browser/server state")
        time.sleep(0.1)


class UIRegressions(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.scratch = Path(tempfile.mkdtemp(prefix="ui-regression-", dir=ROOT / "data"))
        cls.processes = []
        cls.logs = []
        cls.addClassCleanup(cls.cleanup)
        store = json.loads((ROOT / "tests/fixtures/business-store.json").read_text())
        now = "2026-10-20T01:00:00.000Z"
        store.update(demands=[], rooms=[], messages=[], orders=[], portfolios=[])
        for index in range(8):
            for owner in ("buyer-1", "seller-1"):
                demand_id = f"fixture-{owner}-{index}"
                store["demands"].append(dict(
                    id=demand_id, buyerId=owner, title=f"Regression {owner} {index}",
                    description="UI regression fixture", lane="expert", budget=100 + index,
                    deadline="一周内", tags=["Python"], status="matching", createdAt=now))
                if owner == "seller-1":
                    store["rooms"].append(dict(id=f"accepted-{index}", demandId=demand_id,
                        buyerId="seller-1", sellerId="buyer-1", type="task",
                        chatMode="standard", status="negotiating", createdAt=now))
        for index in range(2):
            room_id = f"order-room-{index}"
            store["rooms"].append(dict(id=room_id, demandId="fixture-buyer-1-0",
                buyerId="buyer-1", sellerId="seller-1", type="task", chatMode="standard",
                status="ordered", createdAt=now))
            store["orders"].append(dict(id=f"order-{index}", roomId=room_id,
                buyerId="buyer-1", sellerId="seller-1", amount=100 + index,
                commission=8, status="awaiting_deposit", createdAt=now))
        store["messages"].append(dict(id="unread-fixture", roomId="order-room-0",
            senderId="seller-1", mode="standard", kind="text", text="Unread fixture", createdAt=now))
        data_path = cls.scratch / "store.json"
        data_path.write_text(json.dumps(store))
        node = os.environ.get("NODE_BINARY", "node")
        cls.port = free_port()
        cls.base = f"http://127.0.0.1:{cls.port}"
        cls.start_process([node, "server.mjs"], "server", cwd=ROOT,
            env={**os.environ, "DATA_PATH": str(data_path), "PORT": str(cls.port)})
        wait_for(lambda: request(cls.base + "/api/health").get("ok"))
        driver_port = free_port()
        cls.driver = f"http://127.0.0.1:{driver_port}"
        cls.start_process(["geckodriver", "--host", "127.0.0.1", "--port", str(driver_port), "--websocket-port", str(free_port()),
            "--profile-root", str(cls.scratch)], "webdriver")
        wait_for(lambda: request(cls.driver + "/status").get("ready"))
        session = request(cls.driver + "/session", "POST", {"capabilities": {"alwaysMatch": {
            "browserName": "firefox", "webSocketUrl": True, "moz:firefoxOptions": {"args": ["-headless"]}}}})
        cls.session = cls.driver + "/session/" + session["sessionId"]
        cls.bidi_url=session['capabilities']['webSocketUrl']
        request(cls.session + "/window/rect", "POST", {"width": 1440, "height": 1000})

    @classmethod
    def start_process(cls, command, label, **kwargs):
        log = (cls.scratch / f"{label}.log").open("w")
        cls.logs.append(log)
        cls.processes.append(subprocess.Popen(command, stdout=log, stderr=log, **kwargs))

    @classmethod
    def cleanup(cls):
        if hasattr(cls, "session"):
            try:
                request(cls.session, "DELETE")
            except (RuntimeError, OSError):
                pass
        for process in reversed(cls.processes):
            process.terminate()
            try:
                process.wait(timeout=8)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()
        for log in cls.logs:
            log.close()
        shutil.rmtree(cls.scratch)

    def js(self, script, *args):
        return request(self.session + "/execute/sync", "POST", {"script": script, "args": list(args)})

    def click(self, selector):
        self.js("document.querySelector(arguments[0]).click()", selector)

    def viewport(self,width,height):
        bidi_command(self.bidi_url,[('browsingContext.getTree',{}),('browsingContext.setViewport',lambda rows:{'context':rows[0]['contexts'][0]['context'],'viewport':{'width':width,'height':height},'devicePixelRatio':1})])
        self.assertEqual(self.js('return innerWidth'),width)

    def setUp(self):
        request(self.session + "/window/rect", "POST", {"width": 1440, "height": 1000})
        request(self.session + "/cookie", "DELETE")
        request(self.session + "/url", "POST", {"url": self.base})
        self.js("localStorage.clear()")
        wait_for(lambda: self.js("return !!document.querySelector('#identity-button')"))
        if not self.js("return document.querySelector('#auth-modal').open"):
            self.click('#identity-button')
        wait_for(lambda: self.js("return document.querySelector('#auth-modal').open"))

    def login(self):
        self.click('[data-demo-email="publisher@mijie.demo"]')
        wait_for(lambda: self.js("return !document.querySelector('#auth-modal').open"))

    def test_auth_tabs_keep_readable_contrast_in_all_states(self):
        for width in (1440, 375):
            request(self.session + '/window/rect', 'POST', {'width': width, 'height': 1000})
            for selected in ('login', 'register'):
                self.click(f'[data-auth-tab="{selected}"]')
                for tab in ('login', 'register'):
                    selector = f'[data-auth-tab="{tab}"]'
                    element = request(self.session + '/element', 'POST', {'using': 'css selector', 'value': selector})
                    for interaction in ('normal', 'hover', 'focus'):
                        with self.subTest(width=width, selected=selected, tab=tab, interaction=interaction):
                            request(self.session + '/actions', 'POST', {'actions': [{
                                'type': 'pointer', 'id': 'mouse', 'parameters': {'pointerType': 'mouse'},
                                'actions': [{'type': 'pointerMove', 'duration': 0,
                                    'origin': element if interaction == 'hover' else 'viewport',
                                    'x': 0, 'y': 0}]}]})
                            if interaction == 'focus':
                                request(self.session + '/actions', 'POST', {'actions': [{
                                    'type': 'key', 'id': 'keyboard', 'actions': [
                                        {'type': 'keyDown', 'value': '\ue004'},
                                        {'type': 'keyUp', 'value': '\ue004'}]}]})
                                self.js('document.querySelector(arguments[0]).focus()', selector)
                            else:
                                self.js('document.activeElement?.blur()')
                            time.sleep(0.2)  # Let the existing 160 ms color transitions finish.
                            ratio = self.js("""
                              const element = document.querySelector(arguments[0]);
                              const rgba = value => {
                                const values = value.match(/[\\d.]+/g).map(Number);
                                return [values[0]/255, values[1]/255, values[2]/255, values[3] ?? 1];
                              };
                              const over = (front, back) => front.slice(0,3).map((v,i)=>v*front[3]+back[i]*(1-front[3]));
                              let background = [1,1,1];
                              const chain = [];
                              for (let node=element; node; node=node.parentElement) chain.unshift(node);
                              for (const node of chain) background = over(rgba(getComputedStyle(node).backgroundColor), background);
                              const foreground = over(rgba(getComputedStyle(element).color), background);
                              const luminance = rgb => rgb.map(v=>v<=0.04045?v/12.92:((v+0.055)/1.055)**2.4)
                                .reduce((total,v,i)=>total+v*[0.2126,0.7152,0.0722][i],0);
                              const a=luminance(foreground), b=luminance(background);
                              return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
                            """, selector)
                            self.assertGreaterEqual(ratio, 4.5, 'Login/register text must meet 4.5:1 contrast')

    def test_registration_keeps_verified_code_in_payload(self):
        self.js("""
          const originalFetch = window.fetch;
          window.fetch = async (url, options) => {
            if (['/api/auth/send-code', '/api/auth/verify-code'].includes(url))
              return new Response(JSON.stringify({ok:true}), {status:200});
            if (url === '/api/auth/register') {
              window.registrationPayload = JSON.parse(options.body);
              return new Response(JSON.stringify({error:'Regression: do not create account'}), {status:400});
            }
            return originalFetch(url, options);
          };
        """)
        self.click('[data-auth-tab="register"]')
        self.js("document.querySelector('#register-form input[name=email]').value='ui@example.test'")
        self.click('#send-code-button')
        wait_for(lambda: self.js("return !document.querySelector('#verify-code-button').disabled"))
        self.js("document.querySelector('#register-form input[name=code]').value='123456'")
        self.click('#verify-code-button')
        wait_for(lambda: self.js("return !document.querySelector('#register-rest').disabled"))
        self.js("""
          document.querySelector('#register-form input[name=name]').value='Regression';
          document.querySelector('#register-form input[name=password]').value='Demo123456';
          document.querySelector('#register-form').requestSubmit();
        """)
        payload = wait_for(lambda: self.js("return window.registrationPayload"))
        self.assertEqual(payload['code'], '123456', 'Verified code was dropped from registration')
        self.assertEqual(payload['email'], 'ui@example.test')

    def test_order_rows_select_order_and_corresponding_room(self):
        self.login()
        self.click('[data-view="orders"]')
        wait_for(lambda: self.js("return document.body.dataset.view === 'orders' && document.querySelectorAll('[data-order-id]').length === 2"))
        ids = self.js("return [...document.querySelectorAll('[data-order-id]')].map(e=>e.dataset.orderId)")
        self.assertEqual(ids, ['order-0', 'order-1'], 'Order rows must carry order IDs, even for a shared demand')
        self.click('[data-order-id="order-1"]')
        wait_for(lambda: self.js("return document.querySelector('#advance-order-button').dataset.orderId === 'order-1'"))
        self.assertIn('order-1', self.js("return document.querySelector('#match-subtitle').textContent"))
        self.assertEqual(self.js("return document.querySelector('#advance-order-button').dataset.orderId"), 'order-1')
        request(self.session + "/window/rect", "POST", {"width": 375, "height": 812})
        self.click('[data-view="orders"]')
        wait_for(lambda: self.js("return !!document.querySelector('[data-order-id=order-0]')"))
        self.click('[data-order-id="order-0"]')
        wait_for(lambda: self.js("return document.querySelector('#advance-order-button').dataset.orderId === 'order-0'"))
        self.assertGreater(self.js("return document.querySelector('.match-column').getBoundingClientRect().width"), 0,
            'Selecting an order on mobile must reveal its details')
        self.assertIn('order-0', self.js("return document.querySelector('#match-subtitle').textContent"))

    def test_notification_toggle_hides_and_restores_global_reminder(self):
        self.login()
        visible = "return !document.querySelector('#message-unread-dot').classList.contains('is-hidden')"
        self.assertTrue(self.js(visible))
        self.click('[data-view="profile"]')
        self.click('[data-service-action="notifications"]')
        self.assertFalse(self.js(visible), 'Disabling notifications must immediately hide the global reminder')
        request(self.session + '/refresh', 'POST', {})
        wait_for(lambda: self.js("return !document.querySelector('#auth-modal').open"))
        self.assertFalse(self.js(visible), 'Disabled notification preference must survive reload')
        self.click('[data-service-action="notifications"]')
        self.assertTrue(self.js(visible), 'Re-enabling notifications must preserve unread messages')

    def test_mobile_order_advancement_keeps_conversation_visible(self):
        self.login()
        request(self.session + "/window/rect", "POST", {"width": 375, "height": 812})
        self.click('[data-view="rooms"]')
        wait_for(lambda: self.js("return !!document.querySelector('[data-room-id=order-room-0]')"))
        self.click('[data-room-id="order-room-0"]')
        wait_for(lambda: self.js("return document.querySelector('#advance-order-button').textContent === '模拟托管付款'"))
        self.click('#advance-order-button')
        wait_for(lambda: self.js("return document.querySelector('#advance-order-button').textContent === '任务进行中'"))
        self.assertGreater(self.js("return document.querySelector('.deal-column').getBoundingClientRect().width"), 0,
            'Advancing an order must keep the mobile conversation visible')

    def test_profile_view_all_exposes_records_beyond_six_in_each_section(self):
        self.login()
        self.js("localStorage.setItem('mijie.favorites.buyer-1', JSON.stringify(Array.from({length:8},(_,i)=>'fixture-seller-1-'+i)))")
        request(self.session + '/refresh', 'POST', {})
        wait_for(lambda: self.js("return !document.querySelector('#auth-modal').open"))
        self.click('[data-view="profile"]')
        for section in ('published', 'accepted', 'favorites'):
            with self.subTest(section=section):
                self.click(f'[data-profile-section="{section}"]')
                self.assertEqual(self.js("return document.querySelectorAll('#profile-content-list [data-profile-demand-id]').length"), 6)
                self.click('#profile-view-all')
                self.assertEqual(self.js("return document.querySelectorAll('#profile-content-list [data-profile-demand-id]').length"), 8,
                    'View all must expand the complete section, not just scroll')
                self.assertEqual(self.js("return document.querySelector('#profile-view-all').getAttribute('aria-expanded')"), 'true')
                self.click('#profile-view-all')
                self.assertEqual(self.js("return document.querySelectorAll('#profile-content-list [data-profile-demand-id]').length"), 6)
        self.click('[data-profile-section="transactions"]')
        self.click('#profile-view-all')
        self.assertEqual(self.js("return document.body.dataset.view"), 'orders')

    def test_workbench_segmented_controls_do_not_inherit_white_auth_text(self):
        self.login()
        self.click('[data-view="market"]')
        wait_for(lambda: self.js("return !!document.querySelector('.rd-category-panel [data-category=project]')"))
        color = self.js("return getComputedStyle(document.querySelector('.rd-category-panel [data-category=project]')).color")
        self.assertNotIn('255, 255, 255', color, 'Auth text styles leaked into workbench filters')
        self.click('#new-demand-button')
        wait_for(lambda: self.js("return !!document.querySelector('#publish-form select')"))
        color = self.js("return getComputedStyle(document.querySelector('#publish-form select')).color")
        self.assertNotIn('255, 255, 255', color, 'Auth text styles leaked into demand form')

    def test_profile_expansion_resets_on_section_and_account_switch(self):
        self.login()
        self.click('[data-view="profile"]')
        count = "return document.querySelectorAll('#profile-content-list [data-profile-demand-id]').length"
        self.click('#profile-view-all')
        self.assertEqual(self.js(count), 8)
        self.click('[data-profile-section="accepted"]')
        self.assertEqual(self.js(count), 6, 'Switching from an expanded section must reset expansion')
        self.click('[data-profile-section="published"]')
        self.assertEqual(self.js(count), 6)
        self.click('#profile-view-all')
        self.assertEqual(self.js(count), 8)
        self.click('#identity-button')
        self.click('#logout-button')
        wait_for(lambda: self.js("return document.body.dataset.view === 'info'"))
        self.click('#identity-button')
        wait_for(lambda: self.js("return document.querySelector('#auth-modal').open"))
        self.click('[data-demo-email="provider@mijie.demo"]')
        wait_for(lambda: self.js("return !document.querySelector('#auth-modal').open"))
        self.click('[data-view="profile"]')
        wait_for(lambda: self.js(count) == 6)
        self.assertEqual(self.js(count), 6, 'A different account must start with a collapsed profile list')


if __name__ == '__main__':
    unittest.main(verbosity=2)
