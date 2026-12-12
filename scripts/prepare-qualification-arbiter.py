"""Create and faucet-fund an isolated Studio qualification account once.

Secrets stay in the ignored qualification directory. An interrupted funding
attempt must be inspected rather than automatically submitted again.
"""
import json
import argparse
from pathlib import Path

from genlayer_py import create_account, create_client, studionet, studio_devnet

parser = argparse.ArgumentParser()
parser.add_argument('--network', choices=['studionet', 'studio-dev'], default='studionet')
parser.add_argument('--actor', choices=['buyer', 'arbiter'], default='arbiter')
options = parser.parse_args()

root = Path(__file__).resolve().parents[1] / ".qualification"
path = root / ('studionet-test-account.json' if options.actor == 'buyer' else 'studionet-arbiter-account.json')
if not path.exists():
    account = create_account()
    with path.open("x", encoding="utf-8") as handle:
        json.dump({"address": account.address, "privateKey": account.key.to_0x_hex()}, handle)
secret = json.loads(path.read_text(encoding="utf-8"))
account = create_account(secret["privateKey"])
client = create_client(chain=studionet if options.network == 'studionet' else studio_devnet, account=account)
balance = client.get_balance(account.address)
record_path = root / f"{options.network}-{options.actor}-funding.json"
if balance == 0:
    if record_path.exists():
        raise RuntimeError("Inspect the retained funding attempt before retrying.")
    record = {"address": account.address, "amountWei": str(10**18), "status": "reserved"}
    with record_path.open("x", encoding="utf-8") as handle:
        json.dump(record, handle, indent=2)
    result = client.fund_account(account.address, 10**18)
    record.update(status="submitted", result=result.to_0x_hex())
    record_path.write_text(json.dumps(record, indent=2), encoding="utf-8")
    balance = client.get_balance(account.address)
if balance <= 0:
    raise RuntimeError("The qualification account is not funded yet.")
print(json.dumps({"network": options.network, "address": account.address, "balanceWei": str(balance)}))
