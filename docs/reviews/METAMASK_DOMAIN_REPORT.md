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

Observed MetaMask desktop prompt labels the site malicious and flagged as unsafe. It describes phishing or wallet-draining activity. No diagnostic connection was approved. Please advise which provider owns this classification and how to request a manual review.

Primary guidance: https://support.metamask.com/configure/wallet/security-alerts/
