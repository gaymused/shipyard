# GenLayer runtime compatibility

Updated 10 December 2026. Compatibility is established against a pinned runner
and a qualified environment. A documentation example, successful import, or
constructor schema does not establish public-method behavior.

## Version boundaries

Shipyard pins `genlayer-js` 2.2.0 for browser and server integration. Contract
examples identify their Python executor through the immutable runner dependency
in their source header. The reviewed executor 0.4 hashes are maintained in
`lib/genlayer/runners.ts`. Historical source keeps its original dependency.

The isolated qualification environment pins `genlayer-test` 0.30.2 and
`genlayer-py` 0.19.2. The latter is a client package; installing it does not replace
the Python contract library bundled into the selected GenVM runner.

## Observed method incompatibilities

The current pinned runner's comparative helper accepts its comparison rule as
the second positional argument:

```python
accepted = gl.eq_principle.prompt_comparative(candidate, "Comparison rule")
```

A real method execution rejected `principle=` with a positional-only argument
error, despite accepting the constructor schema. Shipyard's local authoring check
rejects that known-invalid named-callback form for this runner. It is a targeted
diagnostic, not a complete Python type checker.

For structured model output, request `response_format="json"`, require a
dictionary, and validate field types, permitted values, and bounds. A real oracle
execution failed while parsing a text-format response as JSON. Shipyard's examples
now request structured responses and retain strict application validation.

An actual message-emitting probe also rejected `gl.get_contract_at` with an
`AttributeError`. The versioned standard library exposes `gl.contract.get_at`,
`gl.contract.interface`, and `gl.contract.deploy`. Unversioned feature pages use
different top-level names. Shipyard's authoring diagnostics and generation
instructions now distinguish these APIs for the pinned runner. The original
failed probe and its deposit reservations remain retained; the revised probe is
qualified separately. Message and child-fee behavior still requires live evidence.

## Equivalence callback semantics

A comparative callback produces a candidate answer independently on each node.
The comparison rule must address relevant decisions, facts, and allowed variation.
Equivalent prose need not match byte for byte.

A non-comparative callback supplies source input. The helper generates an answer
from that input, task, and criteria; validators obtain their own input to judge it.
Passing an already generated answer as source can discard the original question
and evidence. A live oracle revision finalized with an incorrect answer through
that pattern. Finalization alone therefore cannot establish application correctness.

The GitHub summary and content-oracle examples use non-comparative generation with
source-fetching callbacks. The oracle supplies the question, URL, and bounded source
text together, rather than asking a second generation step to infer missing context.
Examples whose callbacks already produce candidate answers use comparative
validation. Host mocks distinguish these operations and do not certify consensus.

## Stored addresses and hosted RPC

A real package schema was returned for its checksum address while the same
lowercase address received a contract-not-found response from the hosted runtime.
The registry retains lowercase addresses for identity and lookup. Shipyard now
normalizes validated addresses to checksum form at the RPC boundary, including
schema and code reads. This changes their representation, not their identity.
An actual lowercase-address check passed the runtime schema, exact archive bytes,
and current value read after this normalization.

## Consensus acceptance

A retained hosted receipt reported `FINALIZED` and `FINISHED_WITH_RETURN` while
the SDK lifecycle outcome was `undetermined`. The underlying receipt recorded
`MAJORITY_DISAGREE`, and a direct read showed unchanged storage. The SDK's
`isSuccessful` shortcut checks the first two fields and is insufficient for this
case.

Shipyard requires an explicit accepted lifecycle outcome as well as a successful
VM return. A finalized negative consensus outcome is a failed action. Missing
consensus evidence remains unresolved. The same check governs browser tracking,
deployment admission, and server write observations. Older successful browser
records keep their identities and require fresh evidence before retaining that
success claim.

## Qualification records

Every change to source bytes invalidates earlier exact-source observations for
that revision. Constructor and method ledgers retain older transactions and their
deposit reservations. Qualification manifests and fee profiles only select matching
source hashes; historical failures cannot be relabeled as passing or silently
reused to qualify changed code.

The recorded evidence and remaining scope are maintained in
`PHASES_5_6_7.md` and `RELEASE_QUALIFICATION.md`. Broader nondeterministic behavior,
adversarial evidence, message fees, and independent security review remain separate
acceptance work.

References: [Calling LLMs](https://docs.genlayer.com/developers/intelligent-contracts/features/calling-llms),
[Equivalence Principle](https://docs.genlayer.com/developers/intelligent-contracts/equivalence-principle),
and the [versioned runner manifest source](https://sdk.genlayer.com/v0.6.0-rc18/executor/v0.4.0/python-sdk/available-runners.html).
