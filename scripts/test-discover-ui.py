"""Two news sections and complete, attributed image rendering in a real browser."""
import importlib.util,unittest,json
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
w=p.legacy.wait_for
class DiscoverUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();cls.shots=p.ROOT/'docs/releases/0.11.7-discover/screenshots';cls.shots.mkdir(parents=True,exist_ok=True)
 def images_ready(self):
  self.js("document.querySelectorAll('[data-news-image]').forEach(e=>e.loading='eager')");w(lambda:self.js("return [...document.querySelectorAll('[data-news-image]')].every(e=>e.complete&&e.naturalWidth>0)"))
 def test_tabs_and_every_card_has_an_attributed_picture(self):
  self.images_ready();self.assertEqual(self.js("return [...document.querySelectorAll('.news-topics a')].map(a=>a.textContent)"),['推荐','AI资讯']);self.assertEqual(self.js("return document.querySelectorAll('.news-tile').length"),12)
  self.assertTrue(self.js("return [...document.querySelectorAll('.news-tile')].every(e=>e.querySelector('img[data-news-image]')&&e.querySelector('.cover-credit').textContent.includes('编辑配图'))"))
  self.assertGreaterEqual(self.js("return new Set([...document.querySelectorAll('.featured-news img[data-news-image]')].map(e=>e.src)).size"),2)
  self.viewport(1600,900);self.screenshot('recommendation-1600')
  for width in [320,390,768,1024,1440,1600]:
   self.viewport(width,900);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
  self.click('.news-topics a:nth-child(2)');self.ready();self.images_ready();self.assertEqual(self.js("return new URLSearchParams(location.search).get('category')"),'AI资讯');self.assertEqual(self.js("return document.querySelector('.news-topics .is-active').textContent"),'AI资讯');self.assertEqual(self.js("return document.querySelectorAll('.featured-news').length"),0);self.screenshot('ai-news-1600')
  self.click('.news-topics a:first-child');self.ready();self.images_ready();self.assertEqual(self.js("return document.querySelector('.news-topics .is-active').textContent"),'推荐')
 def test_original_project_image_survives_and_broken_cover_recovers(self):
  config=json.loads((p.ROOT/'config/news-presentation.json').read_text());self.go('view=article&id='+config['sourceImages'][0]['newsId']);w(lambda:self.js("return document.querySelector('.news-cover.is-source img')?.naturalWidth>0"));self.assertIn('图片出处',self.js("return document.querySelector('.news-image-credit').textContent"));self.assertEqual(self.js("return getComputedStyle(document.querySelector('.news-cover.is-source img')).filter"),'none')
  self.go('view=info');self.images_ready();self.js("document.querySelector('[data-news-image]').src='/intentionally-missing-news-cover.webp'");w(lambda:self.js("const e=document.querySelector('[data-news-image]');return e.dataset.fallback==='1'&&e.complete&&e.naturalWidth>0"));self.assertIn('AI生成',self.js("return document.querySelector('.cover-credit').textContent"));self.viewport(390,900);self.screenshot('recommendation-390')
if __name__=='__main__':unittest.main(verbosity=2)
