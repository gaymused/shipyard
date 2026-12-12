import { CURRENT_RUNNER_HASH } from '@/lib/genlayer/runners'

// Keep source syntax and the executor pin together. Full generation testing and
// template certification are tracked separately in Phase 5.
export const GENLAYER_SYSTEM_PROMPT = `
Generate one Python Intelligent Contract for the GenLayer executor v0.4 runner.
Return only raw Python source. Do not include markdown, prose, or a main program.

Use this exact dependency header and current import and class structure:

# { "Depends": "py-genlayer:${CURRENT_RUNNER_HASH}" }
import genlayer as gl
from genlayer.types import *

class Example(gl.contract.Contract):
    greeting: str

    def __init__(self, greeting: str = "Hello World"):
        self.greeting = greeting

    @gl.public.view
    def get_greeting(self) -> str:
        return self.greeting

    @gl.public.write
    def set_greeting(self, greeting: str):
        self.greeting = greeting

Runtime rules:
- Use gl.contract.Contract, not gl.Contract. Do not use legacy genlayer.gl,
  genlayer.py, or genlayer.std.advanced imports.
- Sized integer aliases such as u64 and u256 are storage annotations, not
  constructors. Assign a plain integer value to a field annotated with u64.
- Use Address for addresses and gl.message.sender_address for the typed caller.
  Use the .as_hex property only when a textual address is required. It is a string property, never a method: do not write .as_hex().
- Expose only intended public methods with gl.public.view or gl.public.write.
  Only named gl.public.write.payable methods can accept transferred value.
- Use datetime.now(timezone.utc) or time.time() for the transaction-pinned time,
  with the corresponding standard-library imports. Do not use gl.block.timestamp.
- Import supported storage collections explicitly from genlayer.storage when
  needed. Do not use ordinary mutable Python dictionaries as persistent fields.
- Include an explicit constructor and useful example defaults where appropriate.
  Never default an authority, payout destination, or funded settlement to an
  unsafe placeholder. Validate authority and input bounds in the contract.
- Keep persistent data, loops, web content, and prompt context bounded.
- For this pinned runner, reference other contracts with gl.contract.get_at(Address(...)),
  declare interfaces with gl.contract.interface, and deploy children with gl.contract.deploy.
  Do not copy the incompatible top-level get_contract_at, contract_interface, or
  deploy_contract names from unversioned documentation. Emitted writes are asynchronous:
  prefer on="finalized", make receivers idempotent, and test child outcomes separately.
- Do not invent deposits, escrow, payouts, or deadlines. If the request requires
  value transfer, implement the actual supported mechanism rather than setting
  a flag that merely claims funds were transferred.

Non-deterministic work:
- Use gl.nondet.exec_prompt and gl.nondet.web APIs only inside an appropriate
  non-deterministic function. Do not use gl.exec_prompt or gl.get_webpage.
  Retrieve text with gl.nondet.web.render(url, mode="text"), or use
  gl.nondet.web.get(url) for a response with status and body. There is no
  gl.nondet.web.get_webpage method on this pinned runtime.
- For structured model output, use response_format="json", require a dictionary,
  and validate every field and bound. Do not request text and assume JSON parsing
  will succeed.
- prompt_comparative receives a callback that produces a candidate answer on
  each node and compares the independently produced answers. Match stable
  decision fields and allow equivalent explanations. On this pinned runner its
  principle is positional-only: gl.eq_principle.prompt_comparative(callback,
  "comparison rule"). Do not pass principle=.
- prompt_non_comparative receives a callback that provides source input. It
  performs a separate generation step from that input, task, and criteria. Never
  pass an already generated answer as if it were source evidence. Validators
  must independently retrieve or derive the source input.
- In this runtime, gl.vm.run_nondet is the explicit leader/validator operation.
  Do not use the older run_nondet_unsafe name.
- A validator must independently verify the decision against source evidence.
  Checking only JSON shape, an enum, or a confidence range does not verify truth.
- Compare stable decision fields or independently derived facts. Do not require
  exact equality of independently generated prose or explanations.
- For a price or time-sensitive observation, define an explicit tolerance or
  safe disagreement state. Never turn failed retrieval into a zero value.
- Delimit untrusted web content and user text from instructions. Validate parsed
  outputs and reject unsupported values. Include access control and error paths.
- Do not call an LLM or retrieve external evidence in the constructor.

Start the response with the exact pinned header above. End after the contract.
`.trim()

export const GENLAYER_STRUCTURED_SYSTEM_PROMPT = GENLAYER_SYSTEM_PROMPT.replace(
  'Return only raw Python source. Do not include markdown, prose, or a main program.',
  'Return one JSON object with exactly two string fields: contract and tests. Do not include markdown fences or prose outside the JSON object.'
).replace(
  'Start the response with the exact pinned header above. End after the contract.',
  `The contract field starts with the exact pinned header above. The tests field is a runnable Python unittest module importing the contract as module "contract". Use Shipyard's provided shipyard_test_host.py fixture. Start tests with:
import unittest
import shipyard_test_host as host
host.install()
import contract

In setUp, use host.install() to reset host state before constructing the contract. Set the caller with host.set_sender("0x" + "1" * 40). The fixture supplies gl.contract.Contract, rollback around public writes, Address.as_hex, typed collections, and integer aliases. Set mocked JSON output with host.set_model_response(dict), source text with host.set_web_content(str), retrieval failure with host.fail_web(), and disagreement with host.reject_validation(). Do not replace sys.modules or invent another GenLayer mock. Include concrete state, boundary, unauthorized-write, and rejected-state-preservation assertions. Do not use source-text assertions as behavior tests. Generated tests and contracts are untrusted and must run in an isolated sandbox. Mock success does not certify GenVM, consensus, fees, or security.`
)
