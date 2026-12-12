"""Fund one generated browser-test address with 0.1 Studio test GEN once."""
import json
import sys
from pathlib import Path
from web3 import Web3
from genlayer_py import create_client, studionet

address = sys.argv[1]
if not Web3.is_address(address) or int(address, 16) == 0:
    raise ValueError('Provide a valid qualification address.')
address = Web3.to_checksum_address(address)
root = Path(__file__).resolve().parents[1] / '.qualification'
record_path = root / f'browser-funding-{address.lower()}.json'
client = create_client(chain=studionet)
balance = client.get_balance(address)
if not record_path.exists():
    record = {'address': address, 'amountWei': str(10**17), 'status': 'reserved'}
    with record_path.open('x', encoding='utf-8') as handle:
        json.dump(record, handle, indent=2)
    result = client.fund_account(address, 10**17)
    record.update(status='submitted', result=result.to_0x_hex())
    record_path.write_text(json.dumps(record, indent=2), encoding='utf-8')
    balance = client.get_balance(address)
if balance <= 0:
    raise RuntimeError('Inspect the retained funding attempt before submitting again.')
print(json.dumps({'address': address, 'balanceWei': str(balance)}))
