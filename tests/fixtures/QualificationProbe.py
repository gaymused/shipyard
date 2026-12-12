# { "Depends": "py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0" }

import genlayer as gl
from genlayer.types import *


class QualificationProbe(gl.contract.Contract):
    value: u256

    def __init__(self):
        self.value = 0

    @gl.public.view
    def get_value(self) -> int:
        return self.value

    @gl.public.write
    def set_value(self, value: int) -> None:
        assert value >= 0, "Value must be nonnegative"
        self.value = value

    @gl.public.write
    def fail(self) -> None:
        raise Exception("Expected qualification failure")
