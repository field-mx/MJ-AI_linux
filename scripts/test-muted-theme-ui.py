"""Check the low-saturation theme with isolated data and real browser rendering."""
import importlib.util,unittest,base64
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class MutedTheme(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();cls.shots=p.ROOT/'docs/releases/0.11.2-muted/screenshots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_muted_palette_layout_charts_and_source_image_integrity(self):
  self.assertEqual(self.js("return getComputedStyle(document.documentElement).getPropertyValue('--portal-accent').trim()"),'#40534b')
  p.legacy.wait_for(lambda:self.js("return getComputedStyle(document.querySelector('#global-nav .is-active')).backgroundColor")== 'rgb(41, 46, 42)')
  self.assertEqual(self.js("return getComputedStyle(document.querySelector('.news-cover:not(.is-source) img')).filter"),'none')
  self.assertEqual(self.js("return getComputedStyle(document.querySelector('.news-cover.is-source img')).filter"),'none')
  for width,columns in [(390,2),(768,3),(1440,4)]:
   self.viewport(width,1000);self.assertEqual(self.js("return getComputedStyle(document.querySelector('.news-grid')).gridTemplateColumns.split(' ').length"),columns);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1);self.screenshot('home-'+str(width))
  self.go('view=rankings');self.assertGreater(self.js("return document.querySelectorAll('.ranking-chart rect').length"),0)
  self.assertTrue(self.js("return [...document.querySelectorAll('.ranking-chart rect')].every(e=>e.getAttribute('fill')&&!['#2563eb','#3b82f6','#0000ff'].includes(e.getAttribute('fill').toLowerCase()))"));self.screenshot('rankings-desktop')
  self.go('view=models');self.assertFalse(self.js("return document.querySelector('.rd-advanced').open"));self.click('[data-model-id=m0]');self.click('[data-model-id=m1]');self.click('[data-action=compare-open]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('.comparison-matrix thead th').length"),3);self.viewport(390,844);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),391);self.screenshot('compare-mobile')
if __name__=='__main__':unittest.main(verbosity=2)
