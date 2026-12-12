"""Recover real, already-submitted fixture references in isolated browsers.

No wallet provider, key, signature, new chain submission, or paid generation is
used. The archive is a reference, and fresh public RPC supplies outcome evidence.
"""
import json
import os
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
os.chdir(ROOT)
BASE=os.environ.get('SHIPYARD_PREVIEW_URL','http://localhost:3012').rstrip('/')
OUT=Path('.qualification/archive-recovery-browser')
OUT.mkdir(parents=True,exist_ok=True)
ledger=json.loads(Path('.qualification/package-execution.json').read_text())
records=[ledger[key]['transaction'] for key in ['deployment','write']]
assert all(item['successful'] and item['phase']=='finalized' for item in records)
archive={'kind':'shipyard-transactions','version':1,'records':records}
checks,errors=[],[]

def record(name):
    checks.append(name)
    (OUT/'report.json').write_text(json.dumps({'complete':False,'checks':checks,'pageErrors':errors},indent=2))
    print(name,flush=True)

with sync_playwright() as playwright:
    browser=playwright.chromium.launch(channel='chrome',headless=True)
    exported=None
    for browser_number in [1,2]:
        context=browser.new_context(viewport={'width':1440,'height':1000},reduced_motion='reduce')
        page=context.new_page()
        page.on('pageerror',lambda error:errors.append(str(error)))
        page.set_default_timeout(60000)
        response=page.goto(BASE+'/settings',wait_until='domcontentloaded',timeout=120000)
        assert response.status==200
        field=page.get_by_label('Transaction archive',exact=True)
        if browser_number==1:
            field.set_input_files({'name':'real-fixture-references.json','mimeType':'application/json','buffer':json.dumps(archive).encode()})
        else:
            field.set_input_files(str(exported))
        page.get_by_role('button',name='Import these references',exact=True).click()
        expect(page.get_by_text('References imported',exact=True)).to_be_visible()
        state=page.evaluate("JSON.parse(localStorage.getItem('shipyard:transactions:v1'))")
        assert len(state)==2 and all(item['phase']=='unresolved' and not item['successful'] and item['provenance']=='imported-archive' for item in state)
        assert all('consumedFees' not in item and 'refundedFees' not in item and 'recoveryHashes' not in item for item in state)
        assert all('contractAddress' not in item for item in state if item['kind']=='deploy')
        page.reload(wait_until='domcontentloaded')
        page.goto(BASE+'/history',wait_until='domcontentloaded',timeout=120000)
        cards=page.get_by_role('region',name='Transaction status',exact=True)
        expect(cards).to_have_count(2)
        for original in records:
            card=cards.filter(has_text=original['hash'])
            expect(card).to_have_count(1)
            card.get_by_role('button',name='Resume tracking',exact=True).click()
            expect(card.get_by_role('status')).to_contain_text('Execution succeeded and finalized.',timeout=180000)
        state=page.evaluate("JSON.parse(localStorage.getItem('shipyard:transactions:v1'))")
        assert all(item['phase']=='finalized' and item['successful'] for item in state)
        assert {item['hash'] for item in state}=={item['hash'] for item in records}
        assert all(item.get('consumedFees') is not None and item.get('refundedFees') is not None for item in state)
        for item in state:
            assert int(item['consumedFees'])+int(item['refundedFees'])==int(item['fees']['deposit'])
        page.reload(wait_until='domcontentloaded')
        expect(page.get_by_text('Execution succeeded and finalized.',exact=False)).to_have_count(2)
        record(f'Browser {browser_number}: import discards outcome claims, reload preserves references, and fresh RPC restores both real outcomes and settled fee accounting')
        if browser_number==1:
            page.goto(BASE+'/settings',wait_until='domcontentloaded',timeout=120000)
            with page.expect_download() as pending:
                page.get_by_role('button',name='Export transaction archive',exact=True).click()
            exported=OUT/'exported-real-transactions.json'
            pending.value.save_as(exported)
            assert len(json.loads(exported.read_text())['records'])==2
            record('Application export transfers the recovered references to a second isolated browser')
        else:
            address=records[0]['contractAddress']
            page.goto(BASE+'/interact/'+address+'?network=studionet',wait_until='domcontentloaded',timeout=120000)
            page.get_by_role('button',name='Read current value',exact=True).click()
            expect(page.get_by_text('Updated from a multi-file package',exact=True)).to_be_visible(timeout=120000)
            record('Recovered package contract remains readable without wallet connection or source editing')
        context.close()
    assert not errors,errors
    browser.close()
(OUT/'report.json').write_text(json.dumps({'complete':True,'checks':checks,'pageErrors':errors,'transactionIds':[item['hash'] for item in records],'scope':'Already-submitted fixture references; two isolated browser stores; fresh public reads; no wallet connection or new chain submission'},indent=2))
