"""Task plaza journeys against an isolated server with ordinary accounts."""
import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
w=p.legacy.wait_for
class TaskPlazaUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();cls.shots=p.ROOT/'docs/releases/0.11.6-task-plaza/screenshots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_guest_navigation_and_legacy_links(self):
  self.go('view=works');self.click('#section-navigation [href="?view=market"]');self.ready()
  self.assertIn('任务广场',self.js("return document.querySelector('#redesign-content').textContent"))
  self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),1)
  self.assertFalse(self.js("return !!document.querySelector('.rd-mode-tabs,.hire-directory,.rd-recommend')"))
  self.assertFalse(self.js("return document.querySelector('#auth-modal').open"))
  for query in ['view=market&tab=hire','view=market&mode=publish','view=market&mode=take']:
   self.go(query);self.assertIn('任务广场',self.js("return document.querySelector('#redesign-content h1').textContent"));self.assertFalse(self.js("return document.querySelector('#auth-modal').open"));self.assertFalse(self.js("return new URLSearchParams(location.search).has('tab')||new URLSearchParams(location.search).has('mode')"))
  for width in [320,390,768,1024,1600]:
   self.viewport(width,900);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1);self.screenshot('plaza-'+str(width))
 def test_search_categories_and_detail(self):
  self.go('view=market');self.fill('#site-search','没有此任务');self.js("document.querySelector('#global-search').requestSubmit()");self.ready();self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),0)
  self.click('[data-action=reset]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),1)
  self.click('.plaza-filter-toggle');self.fill('#plaza-options [name=category]','quick');self.click('#plaza-options [type=submit]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),0)
  self.click('.plaza-filter-toggle');self.fill('#plaza-options [name=category]','project');self.click('#plaza-options [type=submit]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('.task-card').length"),1)
  self.click('.task-card h3 a');self.ready();self.assertIn('整理销售表格',self.js("return document.querySelector('[data-task-detail] h1').textContent"));self.click('[data-action=contact]');w(lambda:self.js("return document.querySelector('#auth-modal').open"))
 def test_publish_action_and_cancel_return_to_public_plaza(self):
  self.go('view=market');self.click('#section-navigation [data-action=publish]');w(lambda:self.js("return document.querySelector('#auth-modal').open"));self.fill('#login-form [name=email]','buyer@example.test');self.fill('#login-form [name=password]','Demo123456');self.js("document.querySelector('#login-form').requestSubmit()");w(lambda:self.js("return !!document.querySelector('#publish-form')"));self.click('[data-action=cancel-publish]');self.ready();self.assertIn('任务广场',self.js("return document.querySelector('#redesign-content h1').textContent"));self.assertFalse(self.js("return !!document.querySelector('.rd-mode-tabs')"))
if __name__=='__main__':unittest.main(verbosity=2)
