"""Exercise installer rollback using temporary files and mocked service controls."""
import importlib.util,os,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('domain_install',Path(__file__).resolve().parents[1]/'deploy/mijie.work/install.py')
module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
class Rollback(unittest.TestCase):
 def test_restore_files_links_and_missing_paths(self):
  with tempfile.TemporaryDirectory()as tmp:
   root=Path(tmp);regular=root/'site';regular.write_text('new');regular.chmod(0o644)
   link=root/'enabled';link.symlink_to('new');added=root/'added';added.write_text('new')
   with patch.object(module.subprocess,'run')as check,patch.object(module,'run')as reload:
    module.restore_nginx({regular:('file',b'previous',0o600),link:('link','previous-target'),added:('missing',)})
    self.assertEqual(regular.read_bytes(),b'previous');self.assertEqual(regular.stat().st_mode&0o777,0o600)
    self.assertEqual(os.readlink(link),'previous-target');self.assertFalse(added.exists())
    check.assert_called_once_with(['nginx','-t'],check=True);reload.assert_called_once_with('systemctl','reload','nginx')
 def test_post_install_failure_restores_previous_proxy(self):
  with tempfile.TemporaryDirectory()as tmp:
   root=Path(tmp);app=root/'app';app.mkdir();(root/'.runtime').mkdir();saved={'previous':'proxy'}
   with patch.object(module.os,'geteuid',return_value=0),patch.object(module,'APP',app),patch.object(module,'ACME_ROOT',root/'acme'),patch.object(module,'UNIT',root/'origin'),patch.object(module,'SITE',root/'site'),patch.object(module,'backup_dir',return_value=root),patch.object(module,'install_nginx',return_value=saved),patch.object(module,'wait_health',side_effect=RuntimeError('health probe failed')),patch.object(module,'restore_origin')as origin,patch.object(module,'restore_nginx')as proxy,patch.object(module.sys,'argv',['install.py','--http']),patch('builtins.open',create=True)as lock,patch.object(module.fcntl,'flock'):
    with self.assertRaisesRegex(RuntimeError,'health probe failed'):module.main()
    origin.assert_called_once_with(None);proxy.assert_called_once_with(saved)
if __name__=='__main__':unittest.main()
