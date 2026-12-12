# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }
import genlayer as gl
from genlayer.types import *
from genlayer.storage import TreeMap, DynArray, allow
import time

class HelloWorld(gl.contract.Contract):
    greeting: str

    def __init__(self, initial_greeting: str = "Hello World!"):
        if len(initial_greeting) > 2048:
            raise ValueError("initial_greeting exceeds the 2048-character limit.")
        self.greeting = initial_greeting

    @gl.public.view
    def get_greeting(self) -> str:
        return self.greeting

    @gl.public.write
    def set_greeting(self, new_greeting: str):
        if len(new_greeting) > 2048:
            raise ValueError("new_greeting exceeds the 2048-character limit.")
        self.greeting = new_greeting
