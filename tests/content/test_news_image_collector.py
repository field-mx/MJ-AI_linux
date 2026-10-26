import importlib.util,unittest,io
from email.message import Message
from pathlib import Path
spec=importlib.util.spec_from_file_location('collector',Path(__file__).resolve().parents[2]/'scripts/collect-news-images.py')
c=importlib.util.module_from_spec(spec);spec.loader.exec_module(c)

class CollectorTests(unittest.TestCase):
 def test_metadata_precedes_body_and_resolves_relative_urls(self):
  html='''<img src="/front/avatar.png"><img src="/body.png" alt="正文"><meta content="/cover.png?x=1&amp;y=2" property="og:image"><meta name="twitter:image" content="/twitter.png">'''
  rows=c.image_candidates(html,'https://huggingface.co/blog/a')
  self.assertEqual([x['url']for x in rows],['https://huggingface.co/cover.png?x=1&y=2','https://huggingface.co/twitter.png','https://huggingface.co/body.png'])
  self.assertTrue(all(x['rightsStatus']=='pending'for x in rows))
 def test_unsafe_and_tracking_urls_are_not_candidates(self):
  html=''.join('<img src="'+s+'">'for s in ['http://127.0.0.1/a','https://huggingface.co.evil.test/a','https://u:p@huggingface.co/a','data:image/png;base64,abc','https://cdn-avatars.huggingface.co/a','https://huggingface.co/track.png'])+'<img width="1" height="1" src="/pixel.png">'
  self.assertEqual(c.image_candidates(html,'https://huggingface.co/blog/a'),[{'url':'https://huggingface.co/track.png','kind':'body','alt':'','rightsStatus':'pending'}])
 def test_script_text_is_not_parsed_as_an_image(self):
  self.assertEqual(c.image_candidates('<script>const x=\'<img src="/not-real.png">\';</script>','https://huggingface.co/blog/a'),[])
 def test_collector_does_not_accept_arbitrary_page_hosts(self):
  self.assertRaises(ValueError,c.validate_page,'https://127.0.0.1/private')
  self.assertRaises(ValueError,c.validate_page,'https://huggingface.co@localhost/a')
  self.assertRaises(ValueError,c.validate_page,'https://huggingface.co/settings')
 def test_fetch_rejects_oversized_and_non_html_responses(self):
  class Response(io.BytesIO):
   def __init__(self,body,kind,length):super().__init__(body);self.headers=Message();self.headers['Content-Type']=kind;self.headers['Content-Length']=str(length)
  class Opener:
   def __init__(self,response):self.response=response
   def open(self,*args,**kwargs):return self.response
  self.assertRaises(ValueError,c.fetch_page,'https://huggingface.co/blog/a',Opener(Response(b'abc','image/png',3)))
  self.assertRaises(ValueError,c.fetch_page,'https://huggingface.co/blog/a',Opener(Response(b'abc','text/html',c.MAX_BYTES+1)))
  self.assertRaises(ValueError,c.fetch_page,'https://huggingface.co/blog/a',Opener(Response(b'x'*(c.MAX_BYTES+1),'text/html',0)))
 def test_redirects_are_never_followed(self):
  self.assertIsNone(c.NoRedirect().redirect_request(None,None,302,'Found',{},'http://127.0.0.1/private'))

if __name__=='__main__':unittest.main()
