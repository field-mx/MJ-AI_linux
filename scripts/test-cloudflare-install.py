"""Fault-injection checks for the tunnel installer; no live service mutations."""
import importlib.util, pathlib, subprocess, tempfile, unittest
from unittest.mock import patch

path = pathlib.Path(__file__).resolve().parents[1] / 'deploy/mijie.work/cloudflare/install.py'
spec = importlib.util.spec_from_file_location('tunnel_install', path)
installer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(installer)

class Rollback(unittest.TestCase):
    def test_untrusted_public_tls_never_restarts_application(self):
        with patch.object(installer.domain, 'wait_health', side_effect=RuntimeError('TLS unavailable')), \
             patch.object(installer.domain, 'backup_dir') as backup, \
             patch.object(installer.domain, 'appctl') as service:
            with self.assertRaisesRegex(RuntimeError, 'TLS unavailable'):
                installer.enable_origin()
            backup.assert_not_called()
            service.assert_not_called()

    def test_failed_origin_change_restores_environment_and_original_timers(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = pathlib.Path(temporary)
            unit = root / 'origin.conf'
            unit.write_bytes(b'previous environment')
            calls = []
            def appctl(*args):
                calls.append(args)
                if args[0] == 'list-units':
                    return 'active.timer loaded active waiting\ninactive.timer loaded inactive dead'
                if args[0] == 'show':
                    return 'active' if args[1] == 'active.timer' else 'inactive'
                return ''
            with patch.object(installer.domain, 'wait_health'), \
                 patch.object(installer.domain, 'UNIT', unit), \
                 patch.object(installer.domain, 'backup_dir', return_value=root), \
                 patch.object(installer.domain, 'appctl', side_effect=appctl), \
                 patch.object(installer.subprocess, 'run', side_effect=subprocess.CalledProcessError(1, 'origin')), \
                 patch.object(installer.domain, 'restore_origin') as restore:
                with self.assertRaises(subprocess.CalledProcessError):
                    installer.enable_origin()
                restore.assert_called_once_with(b'previous environment')
            self.assertIn(('stop', 'active.timer'), calls)
            self.assertIn(('start', 'active.timer'), calls)
            self.assertNotIn(('start', 'inactive.timer'), calls)
            self.assertEqual(unit.read_bytes(), b'previous environment')

if __name__ == '__main__':
    unittest.main()
