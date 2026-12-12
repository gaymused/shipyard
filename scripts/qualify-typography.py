"""Inspect rendered font families and font requests on the local preview."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE = os.environ.get('SHIPYARD_PREVIEW_URL', 'http://localhost:3012').rstrip('/')
OUT = Path('.qualification/typography')
OUT.mkdir(parents=True, exist_ok=True)
routes = ['/', '/dashboard', '/settings', '/registry', '/builders', '/history',
          '/deploy', '/templates', '/compare', '/admin', '/handoff', '/skills',
          '/blog', '/privacy', '/terms', '/interact/invalid',
          '/blog/why-intelligent-contracts-need-machine-trust', '/design-system',
          '/deploy/package', '/blog/package-contracts']
results = []
errors = []
with sync_playwright() as playwright:
    browser = playwright.chromium.launch(channel='chrome', headless=True)
    context = browser.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce')
    page = context.new_page()
    page.on('pageerror', lambda error: errors.append(str(error)))
    for route in routes:
        response = page.goto(BASE + route, wait_until='domcontentloaded', timeout=120000)
        assert response.status == 200, route
        # Next may temporarily retain a hidden streamed segment in the document.
        # Require exactly one rendered heading rather than matching hidden copies.
        page.locator('h1:visible').wait_for(timeout=60000)
        page.wait_for_function("document.fonts.status === 'loaded'", timeout=120000)
        report = page.evaluate("""() => {
            const elements = [...document.querySelectorAll('body *')].filter(el =>
                el.getClientRects().length && (el.matches('input,select,textarea,button') || [...el.childNodes].some(node =>
                    node.nodeType === Node.TEXT_NODE && node.textContent.trim())));
            const fileButtons = [...document.querySelectorAll('input[type=file]')].filter(el => el.getClientRects().length);
            const families = [...new Set([...elements.map(el => getComputedStyle(el).fontFamily), ...fileButtons.map(el => getComputedStyle(el, '::file-selector-button').fontFamily)])];
            const faces = [...document.fonts].filter(face => face.status === 'loaded').map(face => ({family:face.family,weight:face.weight,style:face.style}));
            const requests = performance.getEntriesByType('resource').filter(item => /\\.(woff2?|ttf|otf)(?:\\?|$)/.test(item.name)).map(item => item.name);
            return {families,faces,requests};
        }""")
        result = {'route':route,**report}
        results.append(result)
        (OUT/'report.json').write_text(json.dumps({'complete':False,'results':results,'pageErrors':errors},indent=2))
        assert all(any(approved in family for approved in ['Space Grotesk','Instrument Serif','IBM Plex Mono']) for family in report['families']), result
        assert all(not any(old.lower() in request.lower() for old in ['inter-latin','fira-code','jetbrains','roboto']) for request in report['requests']), result
        assert any(face['family'].strip('\"\'') == 'Space Grotesk' for face in report['faces']), result
        print(json.dumps({'route':route,'families':report['families'],'loadedFaces':len(report['faces'])}),flush=True)
    assert not errors, errors
    context.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete':True,'results':results,'pageErrors':errors},indent=2))
