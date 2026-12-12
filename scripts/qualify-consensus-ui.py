"""Check the actual finalized-undetermined fixture through browser recovery."""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE=os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3012').rstrip('/')
OUT=Path('.qualification/consensus-browser')
OUT.mkdir(parents=True,exist_ok=True)
HASH='0xcaad886af850010ecd56eefd4e8e9aa0312cfc1de82a0986ab093347dca70604'
ledger=json.loads(Path('.qualification/template-methods.json').read_text())
record=next(entry['transaction'] for entry in ledger['cases'].values() if entry.get('transaction',{}).get('hash')==HASH)
assert record['consensusOutcome']=='undetermined' and not record['successful']
archive=json.dumps({'kind':'shipyard-transactions','version':1,'records':[record]}).encode()
errors=[]
with sync_playwright() as playwright:
    browser=playwright.chromium.launch(channel='chrome',headless=True)
    context=browser.new_context(viewport={'width':390,'height':844},reduced_motion='reduce')
    page=context.new_page()
    page.on('pageerror',lambda error:errors.append(str(error)))
    page.goto(BASE+'/settings',wait_until='domcontentloaded',timeout=120000)
    page.get_by_label('Transaction archive',exact=True).set_input_files({'name':'actual-undetermined-reference.json','mimeType':'application/json','buffer':archive})
    page.get_by_role('button',name='Import these references',exact=True).click()
    expect(page.get_by_text('References imported',exact=True)).to_be_visible()
    page.goto(BASE+'/history',wait_until='domcontentloaded',timeout=120000)
    card=page.get_by_role('region',name='Transaction status',exact=True)
    expect(card.get_by_role('status')).to_contain_text('unresolved')
    card.get_by_role('button',name='Resume tracking',exact=True).click()
    expect(card.get_by_role('status')).to_contain_text('failed',timeout=180000)
    expect(card.get_by_text('Consensus outcome: undetermined',exact=True)).to_be_visible()
    expect(card.get_by_text('Execution result: FINISHED_WITH_RETURN',exact=True)).to_be_visible()
    expect(card.get_by_text('The protocol finalized with consensus outcome undetermined. The proposed contract state was not accepted.',exact=True)).to_be_visible()
    state=page.evaluate("JSON.parse(localStorage.getItem('shipyard:transactions:v1'))[0]")
    assert state['hash']==HASH and state['phase']=='failed' and not state['successful']
    assert state['consensusOutcome']=='undetermined'
    page.reload(wait_until='domcontentloaded')
    expect(page.get_by_role('region',name='Transaction status',exact=True).get_by_role('status')).to_contain_text('failed')
    checks=[]
    for width in [390,1440]:
        page.set_viewport_size({'width':width,'height':844 if width==390 else 1000})
        for theme in ['light','dark']:
            page.get_by_label('Appearance',exact=True).select_option(theme)
            page.wait_for_function("document.fonts.status==='loaded'")
            page.add_script_tag(path='.qualification/browser-tools/node_modules/axe-core/axe.min.js')
            result=page.evaluate("async () => ({overflow:document.documentElement.scrollWidth>innerWidth,report:await axe.run('#app-main',{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})})")
            (OUT/f'axe-{width}-{theme}.json').write_text(json.dumps(result,indent=2))
            assert not result['overflow'] and not result['report']['violations'],(width,theme)
            checks.append({'width':width,'theme':theme,'overflow':False,'violations':[]})
    assert not errors,errors
    context.close()
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete':True,'hash':HASH,'state':state,'checks':checks,'pageErrors':errors,'scope':'Actual retained receipt, unresolved import, fresh recovery, reload, and four main-content axe scans; no wallet or new transaction'},indent=2))
print(json.dumps({'complete':True,'outcome':'undetermined','successful':False,'checks':len(checks)}))
