"""Real browser journeys using disposable business data and reviewed public ranking fixtures."""
import importlib.util,json,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('portal',Path(__file__).with_name('test-portal-ui.py'));p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);w=p.legacy.wait_for
class LeaderboardUI(p.PortalUI):
 @classmethod
 def setUpClass(cls):
  super().setUpClass()
  path=cls.scratch/'content-store.json';content=json.loads(path.read_text());manual=json.loads((p.ROOT/'config/ranking-public-snapshot.json').read_text())
  content['models']+=manual['models'];content['rankings']=manual['rankings'];content['sources']=[{'id':'aa-public-snapshot','name':'AA 已审核公开节选','kind':'ranking','permissionStatus':'approved','status':'ready','accessMode':'manual','homepageUrl':'https://artificialanalysis.ai/leaderboards/models','priority':1}]
  for index,(sid,dimension,unit)in enumerate([('epoch-eci','overall','ECI'),('livebench','overall','%'),('livecodebench','coding','%')]):
   entries=[]
   for i in range(4):
    mid=sid+'-fixture-'+str(i);content['models'].append({'id':mid,'displayName':'隔离测试模型'+str(i),'active':True,'creatorName':'隔离测试机构','sourceRefs':[sid]})
    entries.append({'modelId':mid,'sourceModelName':'隔离测试模型'+str(i),'creatorName':'隔离测试机构','creatorRegion':'CN'if i<2 else'US','score':160+i if sid=='epoch-eci'else 80+i,'taskCost':i+1 if sid=='livebench'else None,**({'releasedAt':f'2025-0{i+1}-01T00:00:00Z'}if sid=='epoch-eci'else{})})
   content['sources'].append({'id':sid,'name':'隔离测试 '+sid,'kind':'ranking','permissionStatus':'approved','status':'ready','accessMode':'public_download','homepageUrl':'https://example.org','priority':index+2})
   content['rankings'].append({'id':sid+'-fixture','sourceId':sid,'dimension':dimension,'metricName':'隔离测试评测','higherIsBetter':True,'scoreUnit':unit,'entries':entries,'methodologyUrl':'https://example.org'})
  lb=next(r for r in content['rankings']if r['sourceId']=='livebench')
  for i,e in enumerate(lb['entries']):e['creatorName']=['OpenAI','Anthropic','Google','Meta'][i]
  duplicate={**lb['entries'][-1],'modelId':'overlap-fixture','sourceModelName':'重叠测试模型','creatorName':'OpenAI','creatorRegion':'CN'};lb['entries'].append(duplicate);content['models'].append({'id':'overlap-fixture','displayName':'重叠测试模型','creatorName':'OpenAI','active':True})
  for dim in ['coding','reasoning','research','data_analysis','agentic','browser','design']:
   content['rankings'].append({**lb,'id':'lb-'+dim+'-fixture','dimension':dim,'metricName':'隔离专项 '+dim,'entries':[dict(e)for e in lb['entries']]})
  path.write_text(json.dumps(content));cls.shots=p.ROOT/'.execution/leaderboard-shots';cls.shots.mkdir(parents=True,exist_ok=True)
 def source(self,id):
  self.js("const e=document.querySelector('#leaderboard-filters [name=source]');e.value=arguments[0];e.dispatchEvent(new Event('change',{bubbles:true}))",id);self.ready();w(lambda:self.js("return document.querySelector('.leaderboard-overview').dataset.overviewSource")==id)
 def test_titles_navigation_and_four_real_charts(self):
  self.assertEqual(self.js("return document.querySelector('.pitch-hero h1').textContent"),'AI能做什么？');self.click('#global-nav [data-view=rankings]');self.ready();self.assertEqual(self.js("return document.querySelector('#redesign-content h1').textContent"),'哪些AI好用？');self.assertEqual(self.js("return document.querySelectorAll('[data-overview-panel]').length"),4);self.assertEqual(self.js("return document.querySelectorAll('[data-overview-source] svg').length"),4)
  self.assertEqual(self.js("return document.querySelector('#global-nav .is-active').textContent"),'AI榜单')
  self.assertEqual(self.js("return document.querySelector('.leaderboard-overview').dataset.overviewSource"),'aa-public-snapshot')
  self.assertIn('公开快照',self.js("return document.querySelector('.lb-section-title').textContent"));self.assertTrue(self.js("return !!document.querySelector('[data-overview-panel=speed] rect')"))
  for width in [320,390,768,1024,1600]:
   self.viewport(width,1000);self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1);self.screenshot('overview-'+str(width))
 def test_domestic_source_and_time_axes(self):
  self.go('view=rankings');self.click('[data-action=leaderboard-scope][data-scope=domestic]');self.ready();self.assertIn('8 条',self.js("return document.querySelector('.lb-section-title').textContent"));self.assertEqual(self.js("return new URLSearchParams(location.search).get('scope')"),'domestic')
  self.source('epoch-eci');self.assertIn('ECI',self.js("return document.querySelector('[data-overview-panel=intelligence]').textContent"));self.assertIn('未提供',self.js("return document.querySelector('[data-overview-panel=speed]').textContent"));self.assertIn('发布时间',self.js("return document.querySelector('.lb-view-tabs .is-active').textContent"));self.assertGreater(self.js("return document.querySelectorAll('.leaderboard-feature circle').length"),0)
  self.source('livebench');self.assertGreater(self.js("return document.querySelectorAll('[data-overview-panel=cost] rect').length"),0);self.assertIn('未提供',self.js("return document.querySelector('[data-overview-panel=speed]').textContent"))
  self.source('livecodebench');self.assertIn('编程能力排名',self.js("return document.querySelector('.lb-section-title h2').textContent"));self.assertTrue(self.js("return !!document.querySelector('.leaderboard-feature .lb-no-data')"))
  p.legacy.request(self.session+'/refresh','POST',{});self.ready();self.assertEqual(self.js("return document.querySelector('.leaderboard-overview').dataset.overviewSource"),'livecodebench');self.assertEqual(self.js("return document.querySelector('.lb-scope [aria-pressed=true]').textContent"),'国模')
 def test_tooltip_search_and_compare(self):
  self.go('view=rankings');self.js("document.querySelector('.leaderboard-feature [data-chart-tooltip]').focus()");w(lambda:self.js("return !document.querySelector('.ranking-tooltip').hidden"));self.assertIn('任务成本',self.js("return document.querySelector('.ranking-tooltip').textContent"));self.js('document.activeElement.blur()');self.assertTrue(self.js("return document.querySelector('.ranking-tooltip').hidden"))
  self.fill('#leaderboard-filters [name=q]','没有此模型');self.js("document.querySelector('#leaderboard-filters').requestSubmit()");self.ready();self.assertIn('0 条',self.js("return document.querySelector('.lb-section-title').textContent"));self.assertEqual(self.js("return document.querySelectorAll('.leaderboard-overview rect').length"),0)
  self.go('view=rankings');self.click('[data-source-card="aa-public-snapshot"] [data-action=compare-toggle]');self.click('[data-source-card="aa-public-snapshot"] tbody tr:nth-child(2) [data-action=compare-toggle]');self.click('[data-action=compare-open]');self.ready();self.assertEqual(self.js("return document.querySelectorAll('.comparison-matrix thead th').length"),3)
  self.click('[data-action=compare-publish]');w(lambda:self.js("return document.querySelector('#auth-modal').open"))
 def test_mobile_controls_and_pointer_tooltip(self):
  self.go('view=rankings');self.viewport(390,844);self.click('[data-action=leaderboard-scope][data-scope=domestic]');self.ready();self.assertIn('8 条',self.js("return document.querySelector('.lb-section-title').textContent"));self.source('epoch-eci');self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),391)
  self.go('view=rankings');self.viewport(1600,1000);rect=self.js("const e=document.querySelector('.leaderboard-feature circle');e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)}")
  p.legacy.request(self.session+'/actions','POST',{'actions':[{'type':'pointer','id':'mouse','parameters':{'pointerType':'mouse'},'actions':[{'type':'pointerMove','duration':120,'x':rect['x'],'y':rect['y']}]}]});w(lambda:self.js("return !document.querySelector('.ranking-tooltip').hidden"));self.assertGreater(self.js("return document.querySelector('.ranking-tooltip').textContent.length"),15)
if __name__=='__main__':
 suite=unittest.TestSuite(LeaderboardUI(name)for name in ['test_titles_navigation_and_four_real_charts','test_domestic_source_and_time_axes','test_tooltip_search_and_compare','test_mobile_controls_and_pointer_tooltip']);result=unittest.TextTestRunner(verbosity=2).run(suite);raise SystemExit(not result.wasSuccessful())
