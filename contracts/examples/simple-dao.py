# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
import genlayer as gl
from genlayer.types import *
from genlayer.storage import TreeMap, DynArray, allow
import time

class SimpleDAO(gl.contract.Contract):
    proposal: str
    votes_for: u64
    votes_against: u64
    finalized: bool
    owner: str
    has_voted: TreeMap[str, bool]

    def __init__(self, proposal: str = "Increase contributor rewards by 10%"):
        if len(proposal) > 2048:
            raise ValueError("proposal exceeds the 2048-character limit.")
        self.proposal = proposal
        self.votes_for = 0
        self.votes_against = 0
        self.finalized = False
        self.owner = gl.message.sender_address.as_hex

    @gl.public.view
    def get_proposal(self) -> str:
        return self.proposal

    @gl.public.view
    def get_votes(self) -> str:
        return f"For: {self.votes_for}, Against: {self.votes_against}"

    @gl.public.view
    def passed(self) -> bool:
        return self.votes_for > self.votes_against

    @gl.public.write
    def vote(self, in_favor: bool):
        if self.finalized:
            raise Exception("Voting is closed.")
        addr = gl.message.sender_address.as_hex
        if self.has_voted.get(addr, False):
            raise Exception("You have already voted.")
        if len(self.has_voted) >= 1000:
            raise ValueError("This open-address ballot supports at most 1000 voters.")
        self.has_voted[addr] = True
        if in_favor:
            self.votes_for += 1
        else:
            self.votes_against += 1

    @gl.public.write
    def finalize(self):
        if gl.message.sender_address.as_hex != self.owner:
            raise Exception("Only the owner can finalize.")
        self.finalized = True
