"""Run the profit calendar against synthetic data in a disposable Chrome profile."""
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHROME = shutil.which('google-chrome') or shutil.which('chromium') or r'C:\Program Files\Google\Chrome\Application\chrome.exe'
(ROOT / 'build').mkdir(exist_ok=True)
with tempfile.TemporaryDirectory(dir=ROOT / 'build') as tmp:
    folder = Path(tmp)
    app = folder / 'app'
    shutil.copytree(ROOT / 'app/src/main/assets', app)
    shutil.copy(ROOT / 'tests/profit-ui.js', app / 'fixture.js')
    page = app / 'index.html'
    html = page.read_text(encoding='utf-8').replace(
        '</head>', '<script src="fixture.js"></script></head>')
    page.write_text(html, encoding='utf-8')
    # Chrome enforces a minimum desktop window width. Use an iframe to exercise
    # the actual compact viewport sizes without depending on the host OS.
    host = folder / 'host.html'
    for scenario, width in (('portfolio', 320), ('empty', 390)):
        host.write_text(f'''<!doctype html><meta charset="utf-8"><title>Pending</title>
            <iframe width="{width}" height="740" src="app/index.html?{scenario}"></iframe>
            <script>window.onmessage = event => {{
              if (event.source === frames[0]) document.title = event.data;
            }};</script>''', encoding='utf-8')
        proc = subprocess.run([
            CHROME, '--headless', '--no-first-run', '--disable-background-networking',
            '--disable-extensions', '--disable-gpu', '--window-size=540,940',
            '--user-data-dir=' + str(folder / 'profile'), '--virtual-time-budget=5000',
            '--dump-dom', host.as_uri(),
        ], check=True, capture_output=True, timeout=30)
        title = re.search(r'<title>(.*?)</title>', proc.stdout.decode('utf-8'), re.S).group(1)
        print('Profit calendar', scenario, width, title)
        if title != 'Passed':
            raise RuntimeError(title)
