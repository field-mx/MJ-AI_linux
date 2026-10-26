"""Presentation polish checks with disposable ordinary-user fixtures."""
import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class PresentationUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();cls.shots=p.ROOT/'docs/releases/0.11.5-presentation/screenshots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_home_product_story_and_layout(self):
  self.viewport(1600,900)
  self.assertIn('一站式 AI 资讯与需求解决平台',self.js("return document.querySelector('.pitch-hero').textContent"))
  self.assertEqual(self.js("return [...document.querySelectorAll('.pitch-journey strong')].map(e=>e.textContent)"),['发现 AI','AI榜单','找人落地'])
  self.assertEqual(self.js("return document.querySelectorAll('.featured-news .news-tile').length"),3)
  self.assertTrue(self.js("return [...document.querySelectorAll('.featured-news .news-capability')].every(e=>e.getBoundingClientRect().bottom<innerHeight)"),'All featured capability titles should fit in a desktop 16:9 viewport')
  self.assertTrue(self.js("return [...document.querySelectorAll('#global-nav .nav-item')].every(e=>e.scrollWidth<=e.clientWidth+1)"),'Navigation labels must not clip')
  self.screenshot('home-1600')
  for width in [320,390,768,1024,1440,1600]:
   self.viewport(width,900);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
  self.screenshot('home-1600-final')
  self.click('.pitch-journey a[href*=rankings]');self.ready();self.assertTrue(self.js("return !!document.querySelector('.leaderboard-overview')"));self.click('.leaderboard-hero a[href*=models]');self.ready();self.assertTrue(self.js("return !!document.querySelector('.models-grid')"))
  for width in [390,768,1440]:
   self.viewport(width,900);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
 def test_task_plaza_has_no_submodules(self):
  self.go('view=market&tab=hire');self.viewport(1600,900)
  self.assertIn('任务广场',self.js("return document.querySelector('#redesign-content').textContent"))
  self.assertFalse(self.js("return !!document.querySelector('.rd-mode-tabs,.hire-directory,.rd-recommend')"))
  for width in [320,390,768,1024,1600]:
   self.viewport(width,900);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
  self.screenshot('task-plaza')
if __name__=='__main__':unittest.main(verbosity=2)
