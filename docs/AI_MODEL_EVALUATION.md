# Contract generation model evaluation

Checked on 10 December 2026. This is an evaluation record, not a model certification.
Prices below are OpenRouter's advertised standard token rates at the time of the
check. Provider availability, rate limits, routing filters, caching, and reasoning
usage can change the effective cost.

## Thinking Machines Inkling

| Model ID | Input per million tokens | Output per million tokens | Observed Shipyard result |
| --- | ---: | ---: | --- |
| `thinkingmachines/inkling-small` | $0.45 | $1.20 | Initial request rejected with HTTP 404 because no endpoint supported the requested parameters. |
| `thinkingmachines/inkling-2-small` | $0.15 | $0.50 | Initial counter request returned no usable source artifact after approximately 23 seconds. |

Sources: [Inkling Small](https://openrouter.ai/thinkingmachines/inkling-small),
[Inkling 2 Small](https://openrouter.ai/thinkingmachines/inkling-2-small), and the
[live model catalog](https://openrouter.ai/api/v1/models).

For an illustrative request with 10,000 input tokens and 4,000 billed output
tokens, the advertised rates give $0.0093 for Inkling Small and $0.0035 for Inkling
2 Small. These are calculated examples, not measured Shipyard request costs.
Reasoning can consume billed output tokens without producing usable contract code.

The original model does not advertise the `response_format` parameter in the
catalog. Shipyard now omits that parameter when unsupported and selects reasoning
controls from advertised capabilities. The initial 404 therefore does not establish
poor model quality. The initial Inkling 2 response does not establish that the
model cannot generate contracts either: it was observed before the reasoning
controls were repaired, and its complete token breakdown was not retained.

Neither Inkling model has passed the corrected generator evaluation, generated
test execution, or live behavioral acceptance. Inkling 2 is the cheaper candidate
to evaluate next, but neither is enabled as a production alternative on this evidence.

The model pages also describe a separate free endpoint restricted to agentic
harnesses, with session logging and model-improvement use. That offer must not be
treated as an unrestricted free endpoint for Shipyard's ordinary generation form.
The checked catalog did not contain a separate Inkling `:free` model ID.

## Free and low-cost alternatives

All candidates were evaluated with actual generation requests and current-runtime
schema checks. Generated tests ran in isolated containers with no network access,
bounded resources, and a shared test host. The host simulates selected caller,
rollback, model, and retrieval behavior; it does not execute GenVM or certify
consensus, storage encoding, fees, or security.

| Candidate | Observation | Qualification limit |
| --- | --- | --- |
| `meta/muse-ember-1.1:free` | Counter, owner-note, and bounded-voting suites passed 20 generated tests. The initial evidence artifact failed nine tests; after explicit property and web-API instructions, its replacement passed the schema check and eleven generated tests. Provider-reported cost was zero. | Earlier failures remain recorded. No generated-contract live deployment or independent adversarial acceptance yet. |
| `nvidia/nemotron-3.5-super-vl:free` | Both corrected artifacts passed schema checks. The generated counter test used an invalid setup increment; owner-note source called `Address.as_hex` as a method rather than a property. | Both generated test suites failed; unsuitable for promotion on this evidence. |
| `google/gemma-4-31b-it:free` | HTTP 429 on initial and controlled attempts. | No source-quality conclusion; availability failed for this account and route. |
| `qwen/qwen3-coder-next` | Two schema-valid artifacts, approximately $0.00221636 total reported cost. | Both generated suites failed because of invented host mocks in the earlier prompt version; corrected-prompt evaluation remains outstanding. |
| `qwen/qwen3-30b-a3b-instruct-2507` | Counter schema accepted; reported cost $0.0003611. Eleven of twelve generated tests passed. | One generated test incorrectly expected a valid total of 10,000 to be rejected. |

Muse is available as an explicitly experimental free preview. It is the default
when no model override is configured; the paid Qwen option remains available only
with a configured recurring budget. The repaired evaluation covers four tasks and
31 passing generated tests, but earlier failed requests and artifacts are retained.
Passing a model's own generated tests does not establish broad reliability or
independent security acceptance.

The actual authenticated local generation endpoint also returned a counter draft,
passed its Studionet schema check without repair, and reported zero provider cost.
All eight tests in that separate artifact passed isolated execution. Generated
tests are still labelled unexecuted in the product until the user runs them.

Free requests require the same signed session and durable per-wallet quota as paid
requests. Shipyard rechecks the live quote and refuses a nonzero price for a free
model before inference; provider maximum prices are zero. This preview does not
authorize recurring paid spending. Runtime rejection permits at most one further
zero-price repair request. The unconfigured paid service remains unavailable.

## Budget accounting

The owner authorized a second, separate one-time $0.50 evaluation allowance.
Its ledger reserves $0.49709056 and records $0.00257746 in known reported charges.
Reservations include failed requests whose final charge was not established and
are not silently refunded. Remaining conservative capacity is $0.00290944.
Subsequent controlled retries were verified to have zero quoted token cost and
zero maximum provider price, preventing paid fallback.

This allowance does not authorize recurring production spending. The earlier
$0.50 ledger remains separate. Raw artifacts, observations, and ledgers are kept
in ignored qualification storage; no API credentials belong in this document.
