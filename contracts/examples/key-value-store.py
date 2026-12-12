# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
import genlayer as gl
from genlayer.types import *
from genlayer.storage import TreeMap, DynArray, allow
import time

class KeyValueStore(gl.contract.Contract):
    store: TreeMap[str, str]
    owner: str

    def __init__(self):
        self.owner = gl.message.sender_address.as_hex

    @gl.public.write
    def set(self, key: str, value: str):
        if len(key) > 2048:
            raise ValueError("key exceeds the 2048-character limit.")
        if len(value) > 2048:
            raise ValueError("value exceeds the 2048-character limit.")
        if gl.message.sender_address.as_hex != self.owner:
            raise Exception("Only the owner can write to this store.")
        if key not in self.store and len(self.store) >= 1000:
            raise ValueError("This demonstration supports at most 1000 keys.")
        self.store[key] = value

    @gl.public.view
    def get(self, key: str) -> str:
        if len(key) > 2048:
            raise ValueError("key exceeds the 2048-character limit.")
        return self.store.get(key, "")

    @gl.public.view
    def has(self, key: str) -> bool:
        if len(key) > 2048:
            raise ValueError("key exceeds the 2048-character limit.")
        return key in self.store

    @gl.public.write
    def delete(self, key: str):
        if len(key) > 2048:
            raise ValueError("key exceeds the 2048-character limit.")
        if gl.message.sender_address.as_hex != self.owner:
            raise Exception("Only the owner can delete keys.")
        if key in self.store:
            del self.store[key]
