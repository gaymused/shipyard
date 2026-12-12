"""Bounded test host for generated Shipyard Python unit tests.

Use install() before importing contract, then set_sender(), set_model_response(),
set_web_content(), or reject_validation() in each test. This models selected host
behavior, rollback, and caller identity. It does not execute GenVM or certify
consensus, fees, storage encoding, or external facts. No network calls are made.
"""
import copy
import functools
import json
import sys
import types
import typing

class Address(str):
    @property
    def as_hex(self):
        return str(self).lower()

K=typing.TypeVar('K')
V=typing.TypeVar('V')
class TreeMap(dict,typing.Generic[K,V]):pass
class DynArray(list,typing.Generic[V]):pass

class Contract:
    def __new__(cls,*args,**kwargs):
        instance=super().__new__(cls)
        for name,annotation in getattr(cls,'__annotations__',{}).items():
            origin=typing.get_origin(annotation)
            if origin in (TreeMap,DynArray):setattr(instance,name,origin())
        return instance

class Write:
    def __call__(self,function):
        @functools.wraps(function)
        def wrapped(instance,*args,**kwargs):
            before=copy.deepcopy(instance.__dict__)
            try:return function(instance,*args,**kwargs)
            except BaseException:
                instance.__dict__.clear()
                instance.__dict__.update(before)
                raise
        return wrapped
    @property
    def payable(self):return self

class Return:
    def __init__(self,value):self.calldata=value

_gl=None
_response={}
_content=''
_web_error=None
_reject=False

def set_sender(value):
    if _gl is None:raise RuntimeError('Call install() before using the test host.')
    _gl.message.sender_address=Address(value)

def set_model_response(value):
    global _response
    _response=value

def set_web_content(value):
    global _content,_web_error
    _content=value
    _web_error=None

def fail_web(message='Source unavailable'):
    global _web_error
    _web_error=message

def reject_validation(value=True):
    global _reject
    _reject=value

def install():
    global _gl,_response,_content,_web_error,_reject
    _response={};_content='';_web_error=None;_reject=False
    # Keep the module identity stable after contract imports. setUp() resets
    # must affect contract.gl as well as sys.modules and this helper.
    gl=_gl if _gl is not None else types.ModuleType('genlayer')
    gl.__path__=[]
    gl.contract=types.SimpleNamespace(Contract=Contract)
    gl.public=types.SimpleNamespace(view=lambda function:function,write=Write())
    gl.message=types.SimpleNamespace(sender_address=Address('0x'+'1'*40))
    data=types.ModuleType('genlayer.types')
    data.Address=Address
    for name in ['u8','u16','u32','u64','u128','u256','i8','i16','i32','i64','i128','i256','bigint']:setattr(data,name,int)
    gl.types=data
    storage=types.ModuleType('genlayer.storage')
    storage.TreeMap=TreeMap;storage.DynArray=DynArray;storage.allow=lambda cls:cls
    def infer(prompt,*,response_format='text',**kwargs):
        return copy.deepcopy(_response) if response_format=='json' else _response if isinstance(_response,str) else json.dumps(_response)
    def render(*args,**kwargs):
        if _web_error:raise RuntimeError(_web_error)
        return _content
    def candidate(function,*args,**kwargs):
        result=function()
        if _reject:raise RuntimeError('Mocked validator disagreement')
        return result
    def from_source(function,*,task,criteria):
        evidence=function()
        if not isinstance(evidence,str):raise TypeError('Non-comparative input must be source text')
        if _reject:raise RuntimeError('Mocked validator disagreement')
        return _response
    def run_nondet(leader,validator):
        result=leader()
        if _reject or not validator(Return(result)):raise RuntimeError('Mocked validator disagreement')
        return result
    gl.nondet=types.SimpleNamespace(exec_prompt=infer,web=types.SimpleNamespace(render=render,get=lambda *args,**kwargs:types.SimpleNamespace(status=200,body=render().encode())))
    gl.eq_principle=types.SimpleNamespace(strict_eq=candidate,prompt_comparative=candidate,prompt_non_comparative=from_source)
    gl.vm=types.SimpleNamespace(Return=Return,run_nondet=run_nondet,UserError=RuntimeError)
    _gl=gl
    sys.modules.update({'genlayer':gl,'genlayer.types':data,'genlayer.storage':storage})
    return gl
