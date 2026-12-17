import json, sqlite3, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
import replica as r

class ReplicaTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        for d in ['app/dist','data','config']:
            (self.root/d).mkdir(parents=True)
        for n in ('store','content-store'):
            (self.root/'data'/(n+'.json')).write_text('{}')
        for n in ('trades','easywrite','events'):
            db = sqlite3.connect(self.root/'data'/(n+'.sqlite'))
            db.execute('create table t(n)')
            db.close()
        (self.root/'app/dist/build-manifest.json').write_text('{"buildId":"fixture"}')
        (self.root/'config/.env').write_text('# fixture')

    def test_integrity(self):
        self.assertEqual(r.check(self.root),'fixture')
        digest = r.hashes(self.root)
        (self.root/'data/asset').write_text('test')
        self.assertNotEqual(digest,r.hashes(self.root))

    def test_corrupt_db(self):
        (self.root/'data/events.sqlite').write_bytes(b'bad'*500)
        with self.assertRaises(sqlite3.DatabaseError):
            r.check(self.root)

    def test_invalid_store(self):
        (self.root/'data/store.json').write_text('[]')
        with self.assertRaises(RuntimeError):
            r.check(self.root)

    def test_failed_probe_keeps_backup(self):
        inc = self.root/'incoming'
        inc.mkdir()
        for d in r.PARTS:
            (self.root/d).rename(inc/d)
        (inc/'manifest.json').write_text(json.dumps(dict(stamp=123,files=r.hashes(inc),build='fixture')))
        (inc/'manifest.json.sig').write_text('test')
        with patch.object(r,'ROOT',self.root), patch.object(r.subprocess,'run',side_effect=[None,RuntimeError('probe')]):
            with self.assertRaisesRegex(RuntimeError,'probe'):
                r.receive()
        self.assertEqual(list(self.root.iterdir()),[inc])

if __name__=='__main__':
    unittest.main()
