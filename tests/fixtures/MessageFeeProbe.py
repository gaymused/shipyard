# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
import genlayer as gl
from genlayer.types import u64
from genlayer.storage import TreeMap


class MessageFeeProbe(gl.contract.Contract):
    owner: str
    count: u64
    seen: TreeMap[str, bool]

    def __init__(self):
        self.owner = gl.message.sender_address.as_hex
        self.count = 0

    @gl.public.write
    def enqueue(self, marker: str):
        if gl.message.sender_address.as_hex != self.owner:
            raise PermissionError("Only the qualification owner can enqueue messages.")
        if not 1 <= len(marker) <= 80:
            raise ValueError("Provide a bounded message identity.")
        target = gl.contract.get_at(gl.message.contract_address)
        target.emit(on="finalized").deliver(marker)

    @gl.public.write
    def deliver(self, marker: str):
        if gl.message.sender_address != gl.message.contract_address:
            raise PermissionError("Only a message from this contract may deliver.")
        if not 1 <= len(marker) <= 80:
            raise ValueError("Provide a bounded message identity.")
        if not self.seen.get(marker, False):
            self.seen[marker] = True
            self.count += 1

    @gl.public.view
    def get_count(self) -> u64:
        return self.count
