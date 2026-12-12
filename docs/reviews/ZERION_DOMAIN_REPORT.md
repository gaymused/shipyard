We operate Shipyard, an application for GenLayer contract discovery and interaction.
We are requesting review of a site classification reported in Zerion Mobile, or
routing to the team that handles those reviews. This report concerns the mobile
connection experience; we have not reproduced it in the Zerion extension.

Affected origin: `https://chairman-lbs-injuries-doc.trycloudflare.com`.

The owner reported a malicious-site warning while connecting Zerion and MetaMask
on an iPhone. They confirmed that no message signature or transaction was approved.
The precise mobile wording and wallet versions are unavailable. We have not asked
them to bypass or reproduce the warning.

We independently reproduced a malicious-site classification in MetaMask 13.60.0
on the same origin without approving the diagnostic connection. That prompt
describes phishing or wallet-draining risk. The corresponding public review request
is https://github.com/MetaMask/metamask-extension/issues/48640.

Our observed WalletConnect Verify context has matching requested and verification
origins, validation `VALID`, and an unspecified scam flag. The initial public page
scripts matched our local build. These checks do not establish that the site is safe
or that the classification is a false positive.

Please identify the classification owner and advise what evidence is required for
review. We understand that Zerion's Help Center describes its support chat as the
primary contact route. If this extension tracker cannot handle a mobile classification
review, please direct us to the appropriate team or submission route.

No private keys, seed phrases, wallet credentials, signatures, or pairing links are
included in this report.
