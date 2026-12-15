import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from installed_mcp import installed_command, run_installed


class InstalledMcpTests(unittest.TestCase):
    def test_pointer_upgrade_and_rejected_path(self):
        import os
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary).resolve()
            executable = 'knowledge-runtime.exe' if os.name == 'nt' else 'knowledge-runtime'
            for name in ('a' * 64, 'b' * 64):
                directory = root / 'runtimes' / name
                directory.mkdir(parents=True)
                (directory / executable).write_text('fixture', encoding='utf-8')
            pointer = root / 'current.json'
            for release in ('a' * 64, 'b' * 64):
                pointer.write_text(json.dumps(dict(schemaVersion=1, release=release)), encoding='utf-8')
                self.assertEqual(installed_command(root), str(root / 'runtimes' / release / executable))
                with patch('installed_mcp.subprocess.call', return_value=0) as call:
                    self.assertEqual(run_installed(root, root / 'library.db', 'd' * 64), 0)
                    self.assertEqual(call.call_args.args[0][1], '--mcp')
            pointer.write_text(json.dumps(dict(schemaVersion=1, release='../../outside')), encoding='utf-8')
            with self.assertRaises(ValueError): installed_command(root)


if __name__ == '__main__': unittest.main()
