"""Real-browser user journeys against an isolated server and disposable accounts."""
import importlib.util, unittest, time
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
w=p.legacy.wait_for
class CollaborationUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  original_request=p.legacy.request
  def desktop_request(url,method='GET',payload=None):
   if url.endswith('/session') and method=='POST':
    prefs=payload['capabilities']['alwaysMatch']['moz:firefoxOptions'].setdefault('prefs',{})
    prefs.update({'ui.primaryPointerCapabilities':6,'ui.allPointerCapabilities':6})
   return original_request(url,method,payload)
  p.legacy.request=desktop_request
  try: super().setUpClass()
  finally: p.legacy.request=original_request
  cls.shots=p.ROOT/'docs/releases/0.11.3-collaboration/screenshots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_registration_theme(self):
  self.click('#identity-button');w(lambda:self.js("return document.querySelector('#auth-modal').open"));self.click('[data-auth-tab=register]');self.screenshot('before-or-after-register')
  self.assertEqual(self.js("return getComputedStyle(document.querySelector('#auth-modal')).backgroundColor"),'rgb(242, 243, 241)')
  self.assertEqual(self.js("return getComputedStyle(document.querySelector('.school-stage')).display"),'none')
  for width,height in [(1440,1000),(390,844),(320,568)]:
   self.viewport(width,height)
   self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
   self.assertGreaterEqual(self.js("return document.querySelector('#send-code-button').getBoundingClientRect().width"),44)
   self.assertEqual(self.js("return getComputedStyle(document.querySelector('#register-form input')).color"),'rgb(37, 41, 37)')
   self.screenshot('register-'+str(width))

 def test_two_column_contacts_and_mobile_return(self):
  self.login();self.go_room();self.screenshot('before-or-after-chat')
  self.assertEqual(self.js("return getComputedStyle(document.querySelector('#workspace')).gridTemplateColumns.split(' ').length"),2)
  self.assertEqual(self.js("return getComputedStyle(document.querySelector('.match-column')).display"),'none')
  self.assertIn('普通服务者',self.js("return document.querySelector('[data-room-id=room1] h3').textContent"))
  self.fill('#demand-search','没有这个联系人');self.assertEqual(self.js("return document.querySelectorAll('#demand-list [data-room-id]').length"),0)
  self.fill('#demand-search','销售表格');self.assertEqual(self.js("return document.querySelectorAll('#demand-list [data-room-id]').length"),1)
  self.fill('#demand-search','');self.click('#conversation-details-button');w(lambda:self.js("return document.querySelector('#chat-details-dialog').open"));self.assertIn('整理销售表格',self.js("return document.querySelector('#chat-details-content').textContent"));self.click('#chat-details-dialog [data-close-chat-dialog]')
  self.screenshot('chat-desktop');self.viewport(390,844)
  self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),391)
  self.assertGreater(self.js("return document.querySelector('#message-input').getBoundingClientRect().width"),200)
  self.click('#close-deal-button');w(lambda:self.js("return document.querySelector('.demand-column').getBoundingClientRect().width>0"));self.screenshot('contacts-mobile');self.click('[data-room-id=room1]');w(lambda:self.js("return document.querySelector('#message-input').getBoundingClientRect().width>0"));self.screenshot('chat-mobile');self.assertTrue(self.js("const b=document.querySelector('.send-button'),r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))"),'Send button must not be covered by floating controls')
 def test_new_contact_drafts_composition_and_send(self):
  self.login();self.go_room();self.fill('#message-input','任务会话未发送草稿');self.click('#contacts-button');w(lambda:self.js("return document.querySelector('#contacts-dialog').open"));self.click('#contacts-dialog [data-peer-id=seller]');w(lambda:self.js("return document.querySelector('#conversation-modal').open"));self.click('#conversation-modal [type=submit]')
  w(lambda:self.js("return document.querySelectorAll('#demand-list [data-room-id]').length===2 && document.querySelector('#room-demand-title').textContent==='直接私聊'"))
  self.assertEqual(self.js("return document.querySelector('#message-input').value"),'')
  self.fill('#message-input','私聊草稿');self.click('[data-room-id=room1]');w(lambda:self.js("return document.querySelector('#room-demand-title').textContent==='整理销售表格'"));self.assertEqual(self.js("return document.querySelector('#message-input').value"),'任务会话未发送草稿')
  prevented=self.js("const e=new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true});document.querySelector('#message-input').dispatchEvent(e);return e.defaultPrevented")
  self.assertFalse(prevented,'Chinese IME confirmation must not send a message')
  self.fill('#message-input','用户输入后按回车发送');self.js("document.querySelector('#message-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}))")
  w(lambda:'用户输入后按回车发送' in self.js("return document.querySelector('#chat-log').textContent"));self.assertEqual(self.js("return document.querySelector('#message-input').value"),'')
  p.legacy.request(self.session+'/refresh','POST',{});w(lambda:'用户输入后按回车发送' in self.js("return document.querySelector('#chat-log').textContent"))
 def test_history_polling_preserves_scroll_and_focus(self):
  self.login();self.go_room()
  self.js("window.seedDone=false;(async()=>{for(let i=0;i<16;i++)await fetch('/api/rooms/room1/messages',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'历史消息 '+i+' '+ '历史记录'.repeat(30)})});window.seedDone=true})()")
  w(lambda:self.js('return window.seedDone'),timeout=40);w(lambda:'历史消息 15' in self.js("return document.querySelector('#chat-log').textContent"),timeout=15)
  self.js("document.querySelector('#chat-log').scrollTop=0;document.querySelector('#message-input').focus()")
  time.sleep(3.2)
  self.assertLess(self.js("return document.querySelector('#chat-log').scrollTop"),10,'Polling must not drag a reader to the newest message')
  self.assertEqual(self.js('return document.activeElement.id'),'message-input')
 def test_hover_and_reduced_motion(self):
  element=p.legacy.request(self.session+'/element','POST',{'using':'css selector','value':'.news-tile'})
  p.legacy.request(self.session+'/actions','POST',{'actions':[{'type':'pointer','id':'mouse','parameters':{'pointerType':'mouse'},'actions':[{'type':'pointerMove','duration':100,'origin':element,'x':0,'y':0}]}]})
  self.assertTrue(self.js("return matchMedia('(hover:hover) and (pointer:fine)').matches"),'Use a desktop mouse profile for a mouse-hover journey')
  w(lambda:self.js("return getComputedStyle(document.querySelector('.news-tile')).transform!=='none'"));self.screenshot('card-hover')
  port=p.legacy.free_port();driver='http://127.0.0.1:'+str(port)
  self.start_process(['geckodriver','--host','127.0.0.1','--port',str(port),'--profile-root',str(self.scratch)],'reduced-motion-driver')
  w(lambda:p.legacy.request(driver+'/status').get('ready'))
  created=p.legacy.request(driver+'/session','POST',{'capabilities':{'alwaysMatch':{'browserName':'firefox','moz:firefoxOptions':{'args':['-headless'],'prefs':{'ui.primaryPointerCapabilities':6,'ui.allPointerCapabilities':6,'ui.prefersReducedMotion':1}}}}})
  original_session=self.session;reduced_session=driver+'/session/'+created['sessionId']
  try:
   self.session=reduced_session;p.legacy.request(self.session+'/url','POST',{'url':self.base});self.ready()
   self.assertTrue(self.js("return matchMedia('(prefers-reduced-motion: reduce)').matches"))
   element=p.legacy.request(self.session+'/element','POST',{'using':'css selector','value':'.news-tile'})
   p.legacy.request(self.session+'/actions','POST',{'actions':[{'type':'pointer','id':'mouse','parameters':{'pointerType':'mouse'},'actions':[{'type':'pointerMove','duration':0,'origin':element,'x':0,'y':0}]}]})
   self.assertTrue(self.js("return document.querySelector('.news-tile').matches(':hover')"))
   self.assertIn(self.js("return getComputedStyle(document.querySelector('.news-tile')).transform"),['none','matrix(1, 0, 0, 1, 0, 0)'])
  finally:
   p.legacy.request(reduced_session,'DELETE');self.session=original_session
if __name__=='__main__':unittest.main(verbosity=2)
