import genlayer as gl
from .logic import greeting

class PackageProbe(gl.contract.Contract):
    value: str

    def __init__(self, prefix: str = "Hello"):
        if len(prefix) > 100:
            raise ValueError("Prefix is too long.")
        self.value = greeting(prefix)

    @gl.public.view
    def get_value(self) -> str:
        return self.value

    @gl.public.write
    def set_prefix(self, prefix: str):
        if len(prefix) > 100:
            raise ValueError("Prefix is too long.")
        self.value = greeting(prefix)
