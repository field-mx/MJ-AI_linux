"""User journeys for fixed company colors, three company-specific lines and purpose rankings."""
import importlib.util,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('overview',Path(__file__).with_name('test-leaderboard-overview-ui.py'));o=importlib.util.module_from_spec(spec);spec.loader.exec_module(o);w=o.w
class PurposeUI(o.LeaderboardUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();cls.shots=o.p.ROOT/'.execution/purpose-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def choose_purpose_source(self,id):
  self.js("const e=document.querySelector('#purpose-ranking-filters [name=purposeSource]');e.value=arguments[0];e.dispatchEvent(new Event('change',{bubbles:true}))",id);self.ready();w(lambda:self.js("return document.querySelector('.purpose-rankings').dataset.purposeSource")==id)
 def actual_click(self,selector):
  element=o.p.legacy.request(self.session+'/element','POST',{'using':'css selector','value':selector});eid=element['element-6066-11e4-a52e-4f735466cecf'];o.p.legacy.request(self.session+'/element/'+eid+'/click','POST',{})
 def test_company_identity_and_exactly_three_company_lines(self):
  self.go('view=rankings');colors=self.js("return [...document.querySelectorAll('[data-overview-source] .lb-legend span')].map(e=>getComputedStyle(e.querySelector('i')).backgroundColor)");self.assertEqual(len(colors),len(set(colors)));self.assertGreater(len(colors),8)
  lines=self.js("const area=document.querySelector('[data-overview-source]');return [...area.querySelectorAll('[data-company-line]')].map(line=>({maker:line.dataset.lineMaker,color:line.getAttribute('stroke'),points:line.dataset.connectedModels.split(',').map(id=>{const e=[...area.querySelectorAll('[data-point-rank]')].find(e=>e.dataset.modelHighlight===id);return {maker:e.dataset.maker,color:e.querySelector('circle').getAttribute('fill')}})}))")
  self.assertEqual(len(lines),3);self.assertEqual(len(set(l['maker']for l in lines)),3)
  for line in lines:
   self.assertGreaterEqual(len(line['points']),2)
   self.assertTrue(all(e['maker']==line['maker']and e['color']==line['color']for e in line['points']))
  self.assertEqual(self.js("return document.querySelectorAll('[data-top-three-line]').length"),0)
  color=self.js("return document.querySelector('[data-overview-source] [data-maker=DeepSeek] circle').getAttribute('fill')");self.click('[data-action=leaderboard-scope][data-scope=domestic]');self.ready();self.assertEqual(self.js("return document.querySelector('[data-overview-source] [data-maker=DeepSeek] circle').getAttribute('fill')"),color)
 def test_overlapping_points_remain_inspectable_by_mouse_and_keyboard(self):
  self.go('view=rankings');self.source('livebench');selector='[data-overview-source] .leaderboard-feature [data-overlap-count="2"]'
  points=self.js("return [...document.querySelectorAll(arguments[0])].map(e=>({rank:Number(e.dataset.pointRank),opacity:Number(e.querySelector('circle').getAttribute('fill-opacity')),x:e.querySelector('circle').getAttribute('cx'),y:e.querySelector('circle').getAttribute('cy')}))",selector);points.sort(key=lambda e:e['rank']);self.assertEqual(len(points),2);self.assertEqual(points[0]['x'],points[1]['x']);self.assertEqual(points[0]['y'],points[1]['y']);self.assertGreater(points[0]['opacity'],points[1]['opacity'])
  self.actual_click(selector+'[data-point-rank="1"] circle');w(lambda:self.js("return document.querySelector('#rd-dialog').open"));self.assertEqual(self.js("return document.querySelectorAll('#rd-dialog .lb-point-list article').length"),2);self.assertIn('重叠测试模型',self.js("return document.querySelector('#rd-dialog').textContent"));self.click('#rd-dialog [data-action=close-dialog]')
  self.js("document.querySelector(arguments[0]).focus()",selector+'[data-point-rank="1"]');o.p.legacy.request(self.session+'/actions','POST',{'actions':[{'type':'key','id':'keyboard','actions':[{'type':'keyDown','value':'\ue007'},{'type':'keyUp','value':'\ue007'}]}]});w(lambda:self.js("return document.querySelector('#rd-dialog').open"));self.click('#rd-dialog .lb-point-list a');self.ready();self.assertFalse(self.js("return document.querySelector('#rd-dialog').open"));self.assertTrue(self.js("return new URLSearchParams(location.search).get('view')==='model'"))
 def test_purpose_switch_keeps_place_and_source_is_independent(self):
  self.go('view=rankings');self.assertEqual(self.js("return document.querySelector('.purpose-rankings').dataset.purposeSource"),'livebench');self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] svg').length"),4)
  self.js("document.querySelector('.lb-purpose-tabs').scrollIntoView({block:'center'})");before=self.js('return scrollY');self.click('.lb-purpose-tabs a[href*="purpose=research"]');self.ready();self.assertEqual(self.js("return document.querySelector('.purpose-rankings').dataset.purpose"),'research');self.assertAlmostEqual(self.js('return scrollY'),before,delta=35);self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] svg').length"),4)
  self.choose_purpose_source('aa-public-snapshot');self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] svg').length"),0);self.assertIn('未提供',self.js("return document.querySelector('.lb-purpose-note').textContent"));self.click('.lb-purpose-note a[href*="purposeSource=livebench"]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] svg').length"),4);self.assertEqual(self.js("return document.querySelector('[data-overview-source]').dataset.overviewSource"),'aa-public-snapshot')
  self.click('.lb-purpose-tabs a[href*="purpose=office"]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] svg').length"),4)
 def test_unavailable_media_never_reuses_language_scores(self):
  for purpose in ['image','video','speech']:
   self.go('view=rankings&purpose='+purpose);self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] svg').length"),0);self.assertIn('不使用综合智能分数',self.js("return document.querySelector('[data-purpose-section]').textContent"));self.assertEqual(self.js("return document.querySelectorAll('[data-overview-source] svg').length"),4)
 def test_mobile_usage_navigation_scrolling_and_model_dialog(self):
  self.go('view=rankings');self.source('livebench')
  for width in [320,390,768,1024,1600]:
   self.viewport(width,900);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1);self.screenshot('purpose-'+str(width))
  self.viewport(390,844);self.assertEqual(self.js("return getComputedStyle(document.querySelector('body > .quick-toggle')).display"),'none');self.click('.lb-mobile-quick');self.assertTrue(self.js("return document.querySelector('#floating-actions').classList.contains('is-open')"));self.click('body > .quick-toggle');self.assertEqual(self.js("return getComputedStyle(document.querySelector('body > .quick-toggle')).display"),'none');self.js("document.querySelector('[data-purpose-section] .lb-landscape-scroll').scrollLeft=600");self.assertGreater(self.js("return document.querySelector('[data-purpose-section] .lb-landscape-scroll').scrollLeft"),0)
  self.actual_click('[data-purpose-section] .leaderboard-feature [data-point-rank="1"] circle');w(lambda:self.js("return document.querySelector('#rd-dialog').open"));self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),391);self.assertEqual(self.js("return document.querySelectorAll('.lb-point-list article').length"),2)
if __name__=='__main__':
 suite=unittest.TestSuite(PurposeUI(name)for name in ['test_company_identity_and_exactly_three_company_lines','test_overlapping_points_remain_inspectable_by_mouse_and_keyboard','test_purpose_switch_keeps_place_and_source_is_independent','test_unavailable_media_never_reuses_language_scores','test_mobile_usage_navigation_scrolling_and_model_dialog']);result=unittest.TextTestRunner(verbosity=2).run(suite);raise SystemExit(not result.wasSuccessful())
