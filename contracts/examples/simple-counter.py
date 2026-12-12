# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
import genlayer as gl
from genlayer.types import *
from genlayer.storage import TreeMap, DynArray, allow
import time

class SimpleCounter(gl.contract.Contract):
    count: u64
    owner: str

    def __init__(self, start: int = 0):
        if not 0 <= start <= 18446744073709551615:
            raise ValueError("Start is outside the unsigned 64-bit range.")
        self.count = start
        self.owner = gl.message.sender_address.as_hex

    @gl.public.view
    def get_count(self) -> u64:
        return self.count

    @gl.public.write
    def increment(self):
        if self.count == 18446744073709551615:
            raise ValueError("Counter reached its unsigned 64-bit limit.")
        self.count += 1

    @gl.public.write
    def decrement(self):
        if self.count > 0:
            self.count -= 1

    @gl.public.write
    def reset(self):
        if gl.message.sender_address.as_hex != self.owner:
            raise Exception("Only the owner can reset the counter.")
        self.count = 0
