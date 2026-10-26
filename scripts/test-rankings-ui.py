"""Multi-source ranking dashboard browser tests; no production writes."""
import importlib.util,json,unittest
from pathlib import Path
spec=importlib.util.spec_from_file_location('redesign_ui',Path(__file__).with_name('test-redesign-ui.py'))
rd=importlib.util.module_from_spec(spec);spec.loader.exec_module(rd);legacy=rd.legacy
class RankingsUI(unittest.TestCase):
    start_process=classmethod(rd.RedesignUI.start_process.__func__)
    cleanup=classmethod(rd.RedesignUI.cleanup.__func__)
    js=rd.RedesignUI.js;click=rd.RedesignUI.click;viewport=rd.RedesignUI.viewport;ready=rd.RedesignUI.ready
    @classmethod
    def setUpClass(cls):
        rd.RedesignUI.setUpClass.__func__(cls)
        path=cls.scratch/'content-store.json';content=json.loads(path.read_text())
        content['sources']=[dict(id=id,name=name,kind='ranking',permissionStatus='approved',status='ready',accessMode='public_download',lastSuccessAt='2026-10-22T11:00:00Z',lastAttemptAt='2026-10-22T11:00:00Z',homepageUrl='https://example.org') for id,name in [('epoch','Epoch 测试'),('lb','LiveBench 测试')]]
        content['rankings']=[dict(id='r-'+sid,sourceId=sid,dimension='overall',metricId=sid,metricName=name,higherIsBetter=True,scoreUnit='ECI' if sid=='epoch' else '%',methodologyUrl='https://example.org',dataMode='live_cache',entries=[dict(modelId=f'{sid}-{i}',sourceModelName=f'{name} Model {i}',score=168-i*10 if sid=='epoch' else 90-i*5,creatorRegion='CN' if i==0 else 'US',taskCost=None if sid=='epoch' else i+1,metrics={} if sid=='epoch' else dict(Coding=90-i,Research=80-i,Reasoning=85-i)) for i in range(5)]) for sid,name in [('epoch','Epoch'),('lb','LiveBench')]]
        cls.content_path=path;path.write_text(json.dumps(content))
    def setUp(self):
        self.viewport(1440,1000);legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=rankings'});self.ready()
    def test_multi_select_expands_independent_charts_and_restores_url(self):
        self.assertEqual(self.js("return document.querySelectorAll('.ranking-source-card').length"),2)
        self.click('#ranking-filters input[value="epoch"]');self.ready()
        self.assertEqual(self.js("return document.querySelectorAll('.ranking-source-card').length"),1)
        self.assertEqual(self.js("return new URLSearchParams(location.search).get('sources')"),'lb')
        legacy.request(self.session+'/refresh','POST',{});self.ready();self.assertEqual(self.js("return document.querySelectorAll('.ranking-source-card').length"),1)
    def test_cost_and_capability_visualizations_are_honest(self):
        self.js("const s=document.querySelector('#ranking-filters [name=chart]');s.value='cost';s.dispatchEvent(new Event('change',{bubbles:true}))");self.ready()
        self.assertIn('暂无同配置成本',self.js("return document.querySelector('[data-chart-for=epoch]').textContent"))
        self.assertTrue(self.js("return !!document.querySelector('[data-chart-for=lb] svg')"))
        self.js("const s=document.querySelector('#ranking-filters [name=chart]');s.value='capability';s.dispatchEvent(new Event('change',{bubbles:true}))");self.ready()
        self.assertIn('雷达',self.js("return document.querySelector('[data-chart-for=lb] svg').getAttribute('aria-label')"))
        self.assertEqual(self.js("return document.querySelectorAll('[data-chart-for=lb] polygon[stroke-width]').length"),3)
        self.click('[data-source-card=lb] [data-ranking-model="lb-0"]')
        self.assertEqual(self.js("return document.querySelectorAll('[data-chart-for=lb] polygon[stroke-width]').length"),2)
    def test_selection_limit_and_empty_sources(self):
        self.click('[data-ranking-model="lb-3"]');self.click('[data-ranking-model="lb-4"]')
        self.assertFalse(self.js("return document.querySelector('[data-ranking-model=lb-4]').checked"))
        self.click('#ranking-filters input[value=epoch]');self.ready();self.click('#ranking-filters input[value=lb]');self.ready()
        self.assertIn('请至少选择',self.js("return document.querySelector('#ranking-boards').textContent"))
    def test_real_mobile_viewports_keep_chart_scrolling_inside_panel(self):
        for width in (375,768,1024,1440):
            self.viewport(width,1000)
            self.assertLessEqual(self.js('return document.documentElement.scrollWidth'),width+1)
            self.assertTrue(self.js("return !!document.querySelector('.ranking-chart[role=img]')"))
    def test_revision_poll_updates_data_without_resetting_filters_or_collapsed_cards(self):
        preload=legacy.bidi_command(self.bidi_url,[('script.addPreloadScript',{'functionDeclaration':"function(){const original=setInterval;globalThis.setInterval=(fn,ms,...args)=>{if(ms===60000)globalThis.rankingPollForTest=fn;return original(fn,ms,...args)};}"})])[0]['script']
        try:
            legacy.request(self.session+'/url','POST',{'url':self.base+'/?view=rankings&sources=lb&chart=cost'});self.ready()
            self.js("document.querySelector('[data-source-card=lb]').open=false;document.activeElement.blur()")
            content=json.loads(self.content_path.read_text());content['revision']=content.get('revision',1)+1
            content['rankings'][1]['entries'][0]['score']=99
            self.content_path.write_text(json.dumps(content))
            self.js('rankingPollForTest();return true')
            legacy.wait_for(lambda:self.js("return document.querySelector('.ranking-stats strong') && document.querySelector('.ranking-stats').textContent.includes('99')"))
            self.assertEqual(self.js("return new URLSearchParams(location.search).get('sources')"),'lb')
            self.assertEqual(self.js("return new URLSearchParams(location.search).get('chart')"),'cost')
            self.assertFalse(self.js("return document.querySelector('[data-source-card=lb]').open"))
        finally:
            legacy.bidi_command(self.bidi_url,[('script.removePreloadScript',{'script':preload})])
if __name__=='__main__':unittest.main(verbosity=2)
