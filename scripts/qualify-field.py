"""Exercise the approved visual controls and PNG export without a wallet."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

os.chdir(Path(__file__).resolve().parents[1])
out = Path('.qualification/design')
out.mkdir(parents=True, exist_ok=True)
preview_url = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012')
results = []
with sync_playwright() as p:
    browser = p.chromium.launch(channel=os.environ.get('SHIPYARD_BROWSER_CHANNEL', 'chrome'), headless=True)
    for software in [False, True]:
        context = browser.new_context(viewport={'width': 390, 'height': 844}, reduced_motion='reduce', accept_downloads=True)
        if software:
            context.add_init_script("const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return ['webgl','webgl2','experimental-webgl'].includes(type)?null:original.call(this,type,...args)}")
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(preview_url, wait_until='domcontentloaded', timeout=120000)
        page.wait_for_function("document.querySelector('.landing-reference')?.dataset.ready === 'true'", timeout=60000)
        if software:
            assert 'software' in page.locator('.landing-reference').get_attribute('class')
        for canvas in page.locator('.cap-preview, #figCanvas').all():
            assert canvas.evaluate("el => el.getContext('2d').getImageData(0,0,el.width,el.height).data.some((value,index) => index % 4 === 3 && value > 0)"), 'Static illustration is blank'
        page.locator('#modeSelect').select_option('0')
        assert page.locator('#modeSelect').input_value() == '0'
        pixel = int(page.locator('#rPixel').input_value())
        page.locator('#rPixel').press('ArrowRight')
        assert page.locator('#vPixel').inner_text() == f'{pixel + 1}PX'
        page.locator('#tInvert').click()
        assert page.locator('#tInvert').get_attribute('aria-pressed') == 'true'
        page.locator('#tGrain').click()
        assert page.locator('#tGrain').get_attribute('aria-pressed') == 'false'
        page.locator('#seedBtn').click()
        assert 1000 <= int(page.locator('#seedVal').inner_text()) < 10000
        page.locator('#btnRandom').click()
        assert page.locator('#presetName').inner_text() == 'PRESET: RANDOM'
        page.locator('#btnReset').click()
        assert page.locator('#seedVal').inner_text() == '4127'
        assert page.locator('#tInvert').get_attribute('aria-pressed') == 'false'
        assert page.locator('#tGrain').get_attribute('aria-pressed') == 'true'
        assert page.locator('#rFlow').input_value() == '0'
        with page.expect_download(timeout=30000) as download_info:
            page.locator('#btnExport').click()
        target = out / ('export-software.png' if software else 'export-gpu.png')
        download_info.value.save_as(target)
        data = target.read_bytes()
        assert data.startswith(bytes([137, 80, 78, 71, 13, 10, 26, 10])) and len(data) > 1000
        assert not errors, errors
        results.append({'renderer': 'software' if software else 'webgl', 'exportBytes': len(data), 'pageErrors': errors, 'controls': 'passed', 'staticPreviews': 'painted'})
        context.close()
    browser.close()
(out / 'field-check.json').write_text(json.dumps(results, indent=2))
print(json.dumps(results))
