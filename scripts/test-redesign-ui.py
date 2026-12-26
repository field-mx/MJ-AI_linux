"""Isolated browser journeys for the approved information + task marketplace."""
import json
from pathlib import Path
import unittest
import importlib.util
spec=importlib.util.spec_from_file_location('legacy_ui',Path(__file__).with_name('test-ui-regressions.py'))
legacy=importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)

class RedesignUI(unittest.TestCase):
    start_process = classmethod(legacy.UIRegressions.start_process.__func__)
    cleanup = classmethod(legacy.UIRegressions.cleanup.__func__)
    js = legacy.UIRegressions.js
    click = legacy.UIRegressions.click
    viewport = legacy.UIRegressions.viewport

    @classmethod
    def setUpClass(cls):
        legacy.UIRegressions.setUpClass.__func__(cls)
        now='2026-10-22T01:00:00.000Z'
        content={'contentSchemaVersion':1,'revision':1,'generatedAt':now,
          'sources':[{'id':'fixture','name':'测试来源','homepageUrl':'https://example.org','permissionStatus':'approved','status':'ready','accessMode':'manual','lastSuccessAt':now,'priority':1}],
          'news':[{'id':'n1','displayTitle':'AI 可以辅助哪些工作','summary':'公开资讯示例','sourceId':'fixture','canonicalUrl':'https://example.org/news','publishedAt':now,'published':True,'dataMode':'demo'}],
          'models':[{'id':f'm{i}','displayName':f'Fixture model {i}','creatorName':'Fixture','creatorRegion':'CN' if i==0 else 'US','versionLabel':'test','sourceRefs':['fixture'],'active':True,'accessModes':['api'],'capabilityEvidence':[{'capability':'coding','kind':'official_feature','description':'测试能力证据'}]} for i in range(3)],
          'priceOffers':[{'id':f'p{i}','modelId':f'm{i}','providerId':'test','pricingMode':'api','currency':'USD','inputPerMillion':i+1,'outputPerMillion':i+2,'isTrial':False,'officialPriceUrl':'https://example.org','sourceId':'fixture'} for i in range(3)],
          'rankings':[], 'industries':[{'id':'software','name':'软件开发','description':'软件任务'}],
          'applications':[{'id':'app-software','industryId':'software','title':'软件协作','problem':'需要软件帮助','taskTemplate':{'title':'开发工具','description':'开发一个可测试工具','category':'project','tags':['Python']},'aiAssistedSteps':['明确需求'],'humanReviewNotes':'平台示例'}]}
        (cls.scratch/'content-store.json').write_text(json.dumps(content))

    def setUp(self):
        legacy.request(self.session+'/window/rect','POST',{'width':1440,'height':1000})
        self.viewport(1440,1000)
        legacy.request(self.session+'/cookie','DELETE')
        legacy.request(self.session+'/url','POST',{'url':self.base})
        self.js('localStorage.clear();sessionStorage.clear()')

    def ready(self):
        legacy.wait_for(lambda:self.js("return document.querySelector('#redesign-content')?.dataset.ready === 'true'"))

    def test_guest_home_is_public_and_explains_ai_uses(self):
        self.assertFalse(self.js("return document.querySelector('#auth-modal').open"),'Homepage should be browsable without forced login')
        self.ready()
        text=self.js("return document.querySelector('#redesign-content').textContent")
        self.assertIn('已经能做什么',text)
        self.assertIn('AI 可以辅助哪些工作',text)
        self.assertEqual(self.js("return [...document.querySelectorAll('#floating-actions [data-action]')].map(x=>x.dataset.action)"),['publish','messages','app'])

    def test_task_market_filters_and_opens_independent_detail(self):
        self.ready();self.click('#global-nav [data-view="works"]');self.ready()
        self.click('#section-navigation [href="?view=market"]');self.ready()
        self.assertEqual(self.js("return document.querySelector('#search-scope').value"),'tasks')
        self.click('.plaza-filter-toggle')
        self.js("const f=document.querySelector('#plaza-options form');f.elements.category.value='project';f.requestSubmit()")
        self.ready()
        self.click('[data-task-id]');self.ready()
        self.assertEqual(self.js("return new URLSearchParams(location.search).get('view')"),'task')
        self.click('[data-action="contact"]')
        legacy.wait_for(lambda:self.js("return document.querySelector('#auth-modal').open"))
        self.click('#auth-dismiss');self.ready()
        self.assertFalse(self.js("return document.querySelector('#auth-modal').open"))

    def test_model_compare_and_price_filters(self):
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=models'})
        self.ready();self.click('[data-action="compare-toggle"][data-model-id="m0"]');self.click('[data-action="compare-toggle"][data-model-id="m1"]');self.click('[data-action="compare-open"]');self.ready()
        self.assertIn('Fixture model 0',self.js("return document.querySelector('#redesign-content').textContent"))
        self.assertIn('Fixture model 1',self.js("return document.querySelector('#redesign-content').textContent"))
        self.assertEqual(self.js("return new URLSearchParams(location.search).get('view')"),'compare')

    def test_app_truthful_and_ranking_scenarios(self):
        self.ready();self.click('[data-action="app"]')
        legacy.wait_for(lambda:self.js("return document.querySelector('#rd-dialog').open"))
        self.assertIn('暂未上线',self.js("return document.querySelector('#rd-dialog').textContent"))
        self.click('[data-action="close-dialog"]')
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=rankings'})
        self.ready();text=self.js("return document.querySelector('#redesign-content').textContent")
        for value in ('艺术创作','财务管理','性价比排行','暂无'):self.assertIn(value,text)

    def test_industry_draft_survives_login(self):
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=industry&id=software'})
        self.ready();self.click('[data-action="industry-publish"]')
        legacy.wait_for(lambda:self.js("return document.querySelector('#auth-modal').open"))
        self.click('[data-demo-email="publisher@mijie.demo"]')
        legacy.wait_for(lambda:self.js("return !document.querySelector('#auth-modal').open"));self.ready()
        self.assertEqual(self.js("return document.querySelector('#publish-form [name=title]').value"),'开发工具')

    def test_publish_knowledge_question_and_own_task_management(self):
        self.ready();self.click('#floating-actions [data-action="publish"]')
        legacy.wait_for(lambda:self.js("return document.querySelector('#auth-modal').open"))
        self.click('[data-demo-email="publisher@mijie.demo"]')
        legacy.wait_for(lambda:self.js("return !!document.querySelector('#publish-form')"))
        self.js("""const f=document.querySelector('#publish-form');
          f.elements.category.value='qa'; f.elements.title.value='如何选择本地 AI';
          f.elements.description.value='请解释本地部署的模型许可和硬件要求';
          f.elements.budget.value='120.50'; f.requestSubmit();""")
        legacy.wait_for(lambda:self.js("return new URLSearchParams(location.search).get('view') === 'task' && !!document.querySelector('[data-action=close-task]')"))
        self.assertIn('AI知识答疑',self.js("return document.querySelector('#redesign-content').textContent"))
        self.assertIn('120.5',self.js("return document.querySelector('#redesign-content').textContent"))
        self.click('[data-action="duplicate-task"]')
        legacy.wait_for(lambda:self.js("return !!document.querySelector('#publish-form')"))
        self.assertEqual(self.js("return document.querySelector('#publish-form [name=title]').value"),'如何选择本地 AI')
        self.assertTrue(self.js("return !!JSON.parse(localStorage.getItem('mijie.taskDrafts.buyer-1.v1')).id"))

    def test_model_budget_filters_use_input_and_output_together(self):
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=models&pricingMode=api&maxInput=1&maxOutput=2'})
        self.ready();text=self.js("return document.querySelector('#redesign-content').textContent")
        self.assertIn('Fixture model 0',text);self.assertNotIn('Fixture model 1',text)

    def test_saved_news_is_accessible_from_profile(self):
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=article&id=n1'})
        self.ready();self.click('[data-action="favorite"]')
        legacy.wait_for(lambda:self.js("return document.querySelector('#auth-modal').open"))
        self.click('[data-demo-email="publisher@mijie.demo"]')
        legacy.wait_for(lambda:self.js("return localStorage.getItem('mijie.articleFavorites.buyer-1.v1') !== null"))
        self.click('#global-nav [data-view="profile"]')
        legacy.wait_for(lambda:self.js("return document.body.dataset.view === 'profile'"))
        self.click('[data-profile-section="favorites"]');self.click('[data-action="favorite-type"][data-kind="article"]')
        legacy.wait_for(lambda:self.js("return document.querySelector('#profile-content-list').textContent.includes('AI 可以辅助哪些工作')"))

    def test_mobile_public_pages_do_not_overflow_viewport(self):
        for width in (375,768,1024,1440):
            self.viewport(width,812)
            for view in ('info','market','models','rankings'):
                legacy.request(self.session+'/url','POST',{'url':self.base+'/?view='+view});self.ready()
                self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),self.js('return innerWidth')+1,str(width)+' '+view+' overflows the viewport')

    def test_source_prefill_preserves_existing_manual_draft(self):
        self.ready();self.click('#identity-button');self.click('[data-demo-email="publisher@mijie.demo"]')
        legacy.wait_for(lambda:self.js("return !document.querySelector('#auth-modal').open"))
        self.js("localStorage.setItem('mijie.taskDrafts.buyer-1.v1',JSON.stringify({id:'manual',requestId:'manual-request',title:'我手写的标题',description:'不能覆盖的详细需求',category:'qa',budget:'150',deadline:'一周内',tags:[],expiresAt:new Date(Date.now()+86400000).toISOString()}))")
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=article&id=n1'});self.ready();self.click('[data-action="publish"]')
        legacy.wait_for(lambda:self.js("return !!document.querySelector('#publish-form')"))
        self.assertEqual(self.js("return document.querySelector('#publish-form [name=title]').value"),'我手写的标题')
        self.assertEqual(self.js("return document.querySelector('#publish-form [name=description]').value"),'不能覆盖的详细需求')

    def test_shared_comparison_removes_only_selected_column(self):
        self.js("sessionStorage.removeItem('mijie.compare.v1')")
        legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=compare&ids=m0,m1,m2'});self.ready()
        self.click('[data-action="compare-remove"][data-model-id="m1"]');self.ready()
        self.assertEqual(self.js("return new URLSearchParams(location.search).get('ids')"),'m0,m2')

    def test_slow_private_navigation_cannot_replace_newer_public_page(self):
        self.ready();self.click('#identity-button');self.click('[data-demo-email="publisher@mijie.demo"]')
        legacy.wait_for(lambda:self.js("return !document.querySelector('#auth-modal').open"));self.ready()
        self.js("""const original=window.fetch;window.fetch=async (...args)=>{
          const r=await original(...args);
          if(String(args[0])==='/api/bootstrap'){await new Promise(resolve=>setTimeout(resolve,700));setTimeout(()=>window.delayedSettled=true,200);}
          return r;};""")
        self.click('#global-nav [data-view="profile"]');self.click('#global-nav [data-view="info"]')
        legacy.wait_for(lambda:self.js('return window.delayedSettled'));self.ready()
        self.assertEqual(self.js("return new URLSearchParams(location.search).get('view')"),'info')
        self.assertFalse(self.js("return document.querySelector('#redesign-content').classList.contains('is-hidden')"))

    def test_news_filters_restore_from_url(self):
        self.ready()
        self.js("const f=document.querySelector('#news-filters');f.elements.industry.value='software';f.requestSubmit()")
        self.ready();self.assertEqual(self.js("return new URLSearchParams(location.search).get('industry')"),'software')
        self.assertIn('暂无资讯',self.js("return document.querySelector('#redesign-content').textContent"))
        legacy.request(self.session+'/refresh','POST',{});self.ready()
        self.assertEqual(self.js("return document.querySelector('#news-filters [name=industry]').value"),'software')

    def test_order_status_filter_survives_refresh(self):
        self.ready();self.click('#identity-button');self.click('[data-demo-email="publisher@mijie.demo"]')
        legacy.wait_for(lambda:self.js("return !document.querySelector('#auth-modal').open"));self.click('#global-orders')
        legacy.wait_for(lambda:self.js("return !!document.querySelector('#order-filters')"))
        self.js("const f=document.querySelector('#order-filters');f.elements.status.value='completed';f.requestSubmit()")
        legacy.wait_for(lambda:self.js("return new URLSearchParams(location.search).get('status') === 'completed'"))
        legacy.wait_for(lambda:self.js("return document.querySelectorAll('[data-order-id]').length === 0"))
        legacy.request(self.session+'/refresh','POST',{})
        legacy.wait_for(lambda:self.js("return document.querySelector('#order-filters [name=status]')?.value === 'completed'"))
        self.assertEqual(self.js("return document.querySelectorAll('[data-order-id]').length"),0)

if __name__=='__main__':unittest.main(verbosity=2)
