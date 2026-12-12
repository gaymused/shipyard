# Wallet domain warning review

Current product status: the owner reports that warnings no longer appear during
wallet connection and explicitly closes Phase 7. Physical mobile-wallet verification
is deferred to production acceptance in Phase 10. Do not repeat these historical
temporary-domain diagnostics without a new failure. No provider clearance is inferred.

Historical provider review status: no decision established. Recorded 11 December
2026. The owner authorized submission to
MetaMask and Zerion. The MetaMask report was submitted as
[issue 48640](https://github.com/MetaMask/metamask-extension/issues/48640).
The Zerion mobile review was submitted as a routing request in the provider's
official repository, [issue 1146](https://github.com/zeriontech/zerion-wallet-extension/issues/1146).
Its published body explicitly distinguishes the owner's mobile report from the
independent MetaMask desktop reproduction. The Help Center chat was unavailable
through the current support browser. These are published provider review requests,
not confirmations that a support team has accepted or cleared the classification.

## Observations

The owner reported connecting MetaMask Mobile and Zerion on an iPhone to the
temporary Shipyard preview, with a warning recalled as malicious. The owner
confirmed that no message was signed and no transaction was approved. The initial
warning wording and mobile wallet versions were unavailable. A
subsequent isolated MetaMask 13.60.0 desktop check reproduced a malicious-site
classification on the same origin. Its prompt describes phishing or wallet-draining
risk and offers a risk override. No connection was approved during that check.
The exact classification provider remains unconfirmed.
The owner is not being asked to bypass or reproduce the warning.

Affected origin: `https://chairman-lbs-injuries-doc.trycloudflare.com`.

The test page uses Studionet contract
`0x0BC33D9d73865ce316b9ff2654879e9E1F4ba92b`.

## Independently checked evidence

- The initial 23 external script elements on the public contract page reference
  local Next build assets. Every downloaded script matched its local SHA-256.
  This check does not establish the integrity of every dynamically loaded resource
  or prove the application safe.
- The actual public-origin WalletConnect test passed pairing, reload restoration,
  disconnect, same-device links, and unavailable-clipboard recovery. The isolated
  peer received no signing requests.
- The observed Verify context contains identical requested and verification
  origins, validation `VALID`, and `isScam: null`. An unspecified scam flag is
  not an affirmative clean security verdict.
- No exact or parent-domain entry matched this hostname or `genshipyard.com` in
  the checked published MetaMask phishing list. This does not cover every wallet
  classifier, including Blockaid, or establish that the warning is incorrect.
- An earlier connection failure was independently identified as Reown relay code
  3000, `Unauthorized: origin not allowed`. Public-origin pairing subsequently
  passed. Allowlist admission and security classification are separate checks.

Evidence remains in ignored qualification storage: public-preview-script-integrity,
walletconnect-domain-verification, wallet-domain-list-check, and
physical-mobile-owner-observations. Pairing links, credentials, and wallet secrets
must not be attached to a review request.

The isolated warning capture is stored at
`.qualification/vendor-wallet/domain-review-prompt.png`, with prompt evidence in
`domain-review-report.json`. The capture contains only the disposable qualification
wallet, not a user wallet or recovery credentials.

## Review request draft

Subject: Request to investigate a wallet security warning for a Shipyard test preview

We operate Shipyard, an application for GenLayer contract discovery and interaction.
An owner testing our temporary HTTPS preview on an iPhone reported a malicious-site
warning in MetaMask and Zerion while connecting. No message signature or transaction
was approved. We independently reproduced MetaMask 13.60.0 displaying a malicious-site warning
and explaining phishing or wallet-draining risk at the connection prompt. We
captured a screenshot without approving that connection. The mobile warning
wording and versions remain unavailable. We cannot assert that the classification
is a false positive.

Please identify the classification and relevant findings for
`https://chairman-lbs-injuries-doc.trycloudflare.com` and advise on the evidence
required for review. Our observed WalletConnect Verify context has matching origins
and `VALID` validation, with an unspecified scam flag. The initial public page
scripts match our local build. These checks do not override your risk assessment.

## Release treatment

Keep physical signing acceptance open and further approvals on this preview paused.
Do not disable wallet protections, spoof origin metadata, or change domains to evade
the classification. A future staging domain requires its own identity verification
and acceptance; a new hostname alone does not resolve this warning.

MetaMask documents manual support review for URL classifications in its
[security-alert guidance](https://support.metamask.com/configure/wallet/security-alerts/).
Zerion identifies Blockaid as its scanning provider and provides a support route in
its [phishing-protection guidance](https://help.zerion.io/en/articles/8361035-phishing-protection).
WalletConnect documents verification and threat classifications separately in its
[Verify API reference](https://docs.walletconnect.com/wallets/react-native/verify).
