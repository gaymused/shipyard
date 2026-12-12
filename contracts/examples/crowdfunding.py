# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
import genlayer as gl
from genlayer.types import *
from genlayer.storage import TreeMap, DynArray, allow
import time

class Crowdfunding(gl.contract.Contract):
    title: str
    goal: u64
    raised: u64
    owner: str
    finalized: bool
    contributions: TreeMap[str, u64]

    def __init__(self, title: str = "Community Solar Panel Project", goal: int = 1000):
        if len(title) > 2048:
            raise ValueError("title exceeds the 2048-character limit.")
        if not 1 <= len(title) <= 200 or not 1 <= goal <= 1000000000:
            raise ValueError("Provide a bounded title and positive goal.")
        self.title = title
        self.goal = goal
        self.raised = 0
        self.owner = gl.message.sender_address.as_hex
        self.finalized = False

    @gl.public.write
    def contribute(self, amount: int):
        if self.finalized:
            raise Exception("Campaign is closed.")
        if not 1 <= amount <= 1000000000 or self.raised + amount > 1000000000000:
            raise ValueError("Pledge must be positive and within the ledger limits.")
        addr = gl.message.sender_address.as_hex
        if addr not in self.contributions and len(self.contributions) >= 1000:
            raise ValueError("This demonstration supports at most 1000 contributors.")
        prev = self.contributions.get(addr, 0)
        self.contributions[addr] = prev + amount
        self.raised += amount

    @gl.public.view
    def get_progress(self) -> str:
        pct = int((self.raised / self.goal) * 100) if self.goal > 0 else 0
        return f"{self.raised}/{self.goal} ({pct}%)"

    @gl.public.view
    def is_goal_reached(self) -> bool:
        return self.raised >= self.goal

    @gl.public.view
    def get_contribution(self, addr: str) -> u64:
        if len(addr) > 2048:
            raise ValueError("addr exceeds the 2048-character limit.")
        return self.contributions.get(addr, 0)

    @gl.public.write
    def finalize(self):
        if gl.message.sender_address.as_hex != self.owner:
            raise Exception("Only the owner can finalize.")
        self.finalized = True

    @gl.public.view
    def get_title(self) -> str:
        return self.title
