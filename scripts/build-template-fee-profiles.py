"""Build partial source-bound profiles with the pinned official gltest collector.

Run export-template-fee-observations.mjs first. This consumes re-read finalized
receipts only and never submits a transaction. Outputs stay in qualification
storage until branch coverage has been reviewed. Allocation quantities describe
tested allocations with headroom, not proven minimum execution time.
"""
import hashlib
import importlib.metadata
import json
from pathlib import Path
from gltest.fees import FeeProfileCollector

if importlib.metadata.version('genlayer-test') != '0.30.2':
    raise RuntimeError('Use the pinned isolated contract-test environment.')
report=json.loads(Path('.qualification/template-fee-observations.json').read_text())
if report.get('complete') is not True:
    raise RuntimeError('Resume the interrupted fee export before building current profiles.')
collectors={}
coverage={}
identities={}
for item in report['observations']:
    identifier=item['id']
    if not identifier.replace('-','').isalnum():raise ValueError('Invalid template identity')
    source=Path('contracts/examples',identifier+'.py').read_bytes()
    if '0x'+hashlib.sha256(source).hexdigest()!=item['sourceSha256']:raise ValueError('Stale source observation')
    receipt=item['receipt']
    if receipt['status']!='FINALIZED':raise ValueError('Only finalized observations can produce a profile')
    collector=collectors.setdefault(identifier,FeeProfileCollector())
    identities[identifier]={'sourceSha256':item['sourceSha256'],'sourceKeccak':item['sourceKeccak']}
    if item['kind']=='deploy':collector.record_deploy(receipt)
    else:collector.record_method(item['method'],receipt)
    coverage.setdefault(identifier,[]).append({'kind':item['kind'],'method':item.get('method'),'caseId':item.get('caseId'),'transactionId':item['transactionId'],'address':item['address'],'executionResult':receipt.get('txExecutionResultName')})
output=Path('.qualification/template-fee-profiles')
output.mkdir(parents=True,exist_ok=True)
for identifier,collector in collectors.items():
    if not collector.has_observations():raise ValueError('The collector did not accept the observed accounting')
    profile=collector.build_profile(network=report['network'],headroom=1.25,chain_id=report['chainId'])
    profile['sourceHash']=identities[identifier]['sourceKeccak']
    for entry in [profile.get('deploy'),*profile['methods'].values()]:
        if entry is not None and not all(key in entry for key in ['leaderTimeunitsAllocation','validatorTimeunitsAllocation','executionBudgetPerRound']):
            raise ValueError('The profile lacks required measured/allocation fields')
    (output/(identifier+'.json')).write_text(json.dumps(profile,indent=2)+'\n')
(output/'coverage.json').write_text(json.dumps({'checkedAt':report['checkedAt'],'scope':report['scope'],'sourceIdentities':identities,'coverage':coverage,'headroom':1.25,'status':'partial; untested branches are not qualified'},indent=2)+'\n')
print(json.dumps({'templates':len(collectors),'observations':len(report['observations']),'status':'partial profiles built from finalized receipts'}))
