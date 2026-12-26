import importlib.util,unittest,json
from pathlib import Path
spec=importlib.util.spec_from_file_location('market',Path(__file__).with_name('test-market-industries-ui.py'));m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class TaskExamplesUI(m.MarketIndustriesUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass();cls.shots=m.p.ROOT/'.execution/example-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def test_all_industry_type_combinations_and_responsive_cards(self):
  self.go('view=market');self.assertEqual(self.js("return document.querySelectorAll('.demo-task-card').length"),36)
  for industry in ['commerce','marketing','software','manufacturing','education','research']:
   for category in ['quick','project','qa']:
    self.go('view=market&industry='+industry+'&category='+category);self.assertEqual(self.js("return document.querySelectorAll('.demo-task-card').length"),2);self.assertTrue(self.js("return [...document.querySelectorAll('.demo-task-card')].every(e=>e.textContent.includes('演示示例')&&e.querySelector('.task-poster-budget')&&!e.querySelector('[data-action=contact]'))"))
  self.go('view=market&industry=commerce&category=quick');self.click('.plaza-filter-toggle');self.fill('#plaza-options [name=maxBudget]','200');self.js("document.querySelector('#plaza-options form').requestSubmit()");self.ready();self.assertEqual(self.js("return document.querySelectorAll('.demo-task-card').length"),1)
  self.go('view=market&industry=commerce')
  for width in [320,390,768,1024,1600]:
   self.viewport(width,1000);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1);self.screenshot('examples-'+str(width))
 def test_demo_details_template_and_real_task_publication(self):
  before=json.loads((self.scratch/'store.json').read_text());self.go('view=market&industry=commerce&category=quick');self.click('.demo-task-card h3 a');self.ready();self.assertIn('演示任务',self.js("return document.querySelector('#redesign-content').textContent"));self.assertFalse(self.js("return !!document.querySelector('#redesign-content [data-action=contact]')"));after=json.loads((self.scratch/'store.json').read_text());self.assertEqual(before,after)
  self.click('[data-action=use-task-example]');m.p.legacy.wait_for(lambda:self.js("return document.querySelector('#auth-modal').open"));self.fill('#login-form [name=email]','buyer@example.test');self.fill('#login-form [name=password]','Demo123456');self.js("document.querySelector('#login-form').requestSubmit()");m.p.legacy.wait_for(lambda:self.js("return !!document.querySelector('#publish-form')"));self.assertEqual(self.js("return document.querySelector('#publish-form [name=industryId]:checked').value"),'commerce');self.assertEqual(self.js("return document.querySelector('#publish-form [name=category]:checked').value"),'quick')
  self.fill('#publish-form [name=title]','从示例整理的真实需求');self.js("document.querySelector('#publish-form').requestSubmit()");m.p.legacy.wait_for(lambda:self.js("return new URLSearchParams(location.search).get('view')==='task'&&!new URLSearchParams(location.search).get('id').startsWith('example_')"));store=json.loads((self.scratch/'store.json').read_text());self.assertEqual(len(store['demands']),len(before['demands'])+1);self.assertEqual(len(store['rooms']),len(before['rooms']));self.assertEqual(len(store['orders']),len(before['orders']));self.assertFalse(store['demands'][0].get('isDemo',False));self.assertEqual(store['demands'][0]['industryId'],'commerce');self.screenshot('published-real-from-example')
if __name__=='__main__':
 result=unittest.TextTestRunner(verbosity=2).run(unittest.TestSuite(TaskExamplesUI(name)for name in ['test_all_industry_type_combinations_and_responsive_cards','test_demo_details_template_and_real_task_publication']));raise SystemExit(not result.wasSuccessful())
