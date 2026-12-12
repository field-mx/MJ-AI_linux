import importlib.util,unittest,json,base64
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class RankingV14(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();(cls.scratch/'content-store.json').write_text((p.ROOT/'data/content-store.json').read_text());cls.shots=p.ROOT/'.execution/v14-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_annotations_logos_sources_and_mobile(self):
  self.go('view=rankings');self.assertEqual(self.js("return document.querySelector('[data-overview-source]').dataset.overviewSource"),'aa-public-page');self.assertEqual(self.js("return document.querySelector('[data-purpose-section]').dataset.purposeSource"),'aa-public-page')
  self.assertEqual(self.js("return document.querySelector('[data-purpose-section]').dataset.purpose"),'finance')
  self.assertEqual(self.js("return document.querySelectorAll('[data-overview-source] [data-point-label]').length"),26)
  self.assertEqual(self.js("return document.querySelectorAll('[data-overview-source] [data-point-rank]').length"),26)
  self.assertEqual(self.js("return document.querySelectorAll('[data-purpose-section] [data-point-label]').length"),27)
  self.assertEqual(self.js("return document.querySelectorAll('[data-overview-panel=intelligence] image[data-company-logo]').length"),6)
  layout=self.js("const svg=document.querySelector('[data-overview-source] .leaderboard-feature svg');const rows=[...svg.querySelectorAll('[data-point-rank]')].map(g=>{const c=g.querySelector('circle'),t=g.querySelector('[data-point-label]'),b=t.getBBox(),px=+c.getAttribute('cx'),py=+c.getAttribute('cy');return {id:t.dataset.pointLabel,x:b.x,y:b.y,w:b.width,h:b.height,near:Math.hypot(Math.max(b.x-px,0,px-b.x-b.width),Math.max(b.y-py,0,py-b.y-b.height)),text:t.textContent}});return {rows,overlaps:rows.flatMap((a,i)=>rows.slice(i+1).filter(b=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y).map(b=>[a.id,b.id]))}")
  self.assertTrue(all(r['near']<=180 for r in layout['rows']),layout);self.assertEqual(layout['overlaps'],[],layout['overlaps'])
  self.assertNotIn('深入查看评测数据',self.js("return document.querySelector('#redesign-content').textContent"))
  self.assertTrue(self.js("return document.querySelector('[data-purpose-section]').compareDocumentPosition(document.querySelector('[data-ranking-compare]')) & Node.DOCUMENT_POSITION_FOLLOWING"))
  self.assertIn('每 5 分钟检查自动榜单来源',self.js("return document.querySelector('.ranking-sync-note').textContent"))
  for purpose in ['strategy','legal','medical','engineering','economics']:
   self.click('.lb-purpose-tabs a[href*="purpose='+purpose+'"]');self.ready();self.assertGreater(self.js("return document.querySelectorAll('[data-purpose-section] [data-point-label]').length"),20)
  for width in [320,390,768,1024,1600]:
   self.viewport(width,1000);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
  self.viewport(1600,1100);self.go('view=rankings');self.screenshot('overall-desktop');self.js("document.querySelector('[data-purpose-section]').scrollIntoView({block:'start'})");self.screenshot('purpose-desktop')
 def test_inline_compare_search_select_remove_and_reload(self):
  self.go('view=rankings');self.fill('#ranking-compare-search [name=compareQ]','Claude');self.js("document.querySelector('#ranking-compare-search').requestSubmit()");self.ready();self.assertIn('Claude',self.js("return document.querySelector('.compare-model-card h3').textContent"));self.assertGreater(self.js("return document.querySelectorAll('.compare-model-card').length"),1)
  for i in [1,2]:self.click('.compare-model-card:nth-child('+str(i)+') [data-action=compare-toggle]');self.ready()
  self.assertEqual(self.js("return document.querySelectorAll('[data-ranking-compare] .comparison-matrix thead th').length"),3)
  self.assertIn('Artificial Analysis',self.js("return document.querySelector('#ranking-comparison-table').textContent"));self.assertIn('输出速度',self.js("return document.querySelector('#ranking-comparison-table').textContent"))
  self.assertEqual(self.js("return new URLSearchParams(location.search).get('view')"),'rankings');self.js("document.querySelector('[data-ranking-compare]').scrollIntoView({block:'start'})");self.screenshot('comparison-desktop')
  self.viewport(390,844);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),391);self.js("document.querySelector('[data-ranking-compare] .comparison-scroll').scrollLeft=2000");self.assertGreater(self.js("return document.querySelector('[data-ranking-compare] .comparison-scroll').scrollLeft"),0)
  p.legacy.request(self.session+'/refresh','POST',{});self.ready();self.assertEqual(self.js("return document.querySelectorAll('[data-ranking-compare] .comparison-matrix thead th').length"),3)
  self.click('[data-ranking-compare] [data-action=compare-clear]');self.ready();self.assertEqual(self.js("return new URLSearchParams(location.search).get('view')"),'rankings');self.assertEqual(self.js("return document.querySelectorAll('[data-ranking-compare] .comparison-matrix').length"),0)
if __name__=='__main__':
 result=unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(RankingV14(name)for name in ['test_annotations_logos_sources_and_mobile','test_inline_compare_search_select_remove_and_reload']));raise SystemExit(not result.wasSuccessful())
