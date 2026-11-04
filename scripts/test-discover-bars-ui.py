"""Discover company charts and site-wide text decoration checks on an isolated server."""
import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class DiscoverBarsUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();(cls.scratch/'content-store.json').write_text((p.ROOT/'data/content-store.json').read_text());cls.shots=p.ROOT/'.execution/discover-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_charts_and_real_ranking_navigation(self):
  self.go('view=info');self.assertEqual(self.js("return document.querySelectorAll('[data-discover-ranking]').length"),2)
  self.assertEqual(self.js("return new Set([...document.querySelectorAll('[data-discover-ranking]')].map(e=>e.dataset.scoreMax)).size"),1)
  self.assertEqual(self.js("return new Set([...document.querySelectorAll('[data-discover-ranking]')].map(e=>e.dataset.sourceId)).size"),1)
  for scope in ['global','domestic']:
   self.assertGreater(self.js("return document.querySelectorAll('[data-discover-ranking='+arguments[0]+'] [data-company-bar]').length",scope),4)
  for width in [320,390,768,1024,1600]:
   self.viewport(width,1000);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
  self.viewport(1600,1100);self.js("document.querySelector('.discover-rankings').scrollIntoView({block:'center'})");self.screenshot('discover-rankings-desktop')
  self.viewport(390,844);self.js("document.querySelector('[data-discover-ranking=domestic]').scrollIntoView({block:'center'})");self.screenshot('discover-rankings-mobile')
  element=p.legacy.request(self.session+'/element','POST',{'using':'css selector','value':'[data-discover-ranking=domestic] [data-company-bar] rect'});eid=element['element-6066-11e4-a52e-4f735466cecf'];p.legacy.request(self.session+'/element/'+eid+'/click','POST',{});self.ready();self.assertEqual(self.js("return new URLSearchParams(location.search).get('view')"),'rankings');self.assertEqual(self.js("return new URLSearchParams(location.search).get('scope')"),'domestic');self.assertTrue(self.js("return !!new URLSearchParams(location.search).get('q')"))
 def test_no_text_underlines_and_keyboard_focus_remains_visible(self):
  for view in ['info','rankings','market','models','guide']:
   self.go('view='+view)
   self.js("document.querySelectorAll('details.source-footer').forEach(e=>e.open=true)")
   bad=self.js("return [...document.querySelectorAll('body *')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden'&&getComputedStyle(e).textDecorationLine.includes('underline')).slice(0,10).map(e=>e.tagName+':'+e.textContent.slice(0,60))")
   self.assertEqual(bad,[],view+str(bad))
  self.go('view=info');self.js("document.querySelector('#global-nav a').focus()");p.legacy.request(self.session+'/actions','POST',{'actions':[{'type':'key','id':'keyboard','actions':[{'type':'keyDown','value':'\ue004'},{'type':'keyUp','value':'\ue004'}]}]});self.assertEqual(self.js("return getComputedStyle(document.activeElement).textDecorationLine"),'none');self.assertNotEqual(self.js("return getComputedStyle(document.activeElement).outlineStyle"),'none')
if __name__=='__main__':
 names=['test_no_text_underlines_and_keyboard_focus_remains_visible']if'--underline-only'in __import__('sys').argv else ['test_charts_and_real_ranking_navigation','test_no_text_underlines_and_keyboard_focus_remains_visible']
 result=unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(DiscoverBarsUI(n)for n in names));raise SystemExit(not result.wasSuccessful())
