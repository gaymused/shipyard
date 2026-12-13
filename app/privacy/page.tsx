import type { Metadata } from 'next'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata: Metadata = createPageMetadata({
  title: 'Privacy Policy',
  description:
    'Privacy Policy for Shipyard, a browser-based deployment platform for GenLayer Intelligent Contracts.',
  path: '/privacy'
})

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      <div>{children}</div>
    </section>
  )
}

export default function PrivacyPage() {
  return (
    <article className="sy-prose">
      <h1>Privacy Policy</h1>
      <p>Last updated: December 13, 2026</p>
      <p>This policy describes the data that Shipyard processes through genshipyard.com.</p>

      <div>
        <Section title="1. Scope">
          <p>
            This policy applies to the Shipyard website and service at genshipyard.com. It describes
            data processing that is present in the current application. Third-party services have
            their own privacy policies.
          </p>
          <p>
            Shipyard is an open-source project. The project repository is public. Do not post
            personal data, private keys, seed phrases, or passwords in public issues or pull
            requests.
          </p>
        </Section>

        <Section title="2. Data You Provide">
          <ul>
            <li>
              <span>Wallet data</span> when you connect a wallet or use sign-in with Ethereum. The
              service receives your public wallet address and signature request data. It does not
              receive your private key or seed phrase.
            </li>
            <li>
              <span>AI prompts</span> when you use contract generation. The prompt and selected
              model are sent to OpenRouter through the Shipyard server.
            </li>
            <li>
              <span>Contract and transaction data</span> when you deploy, verify, or publish a
              contract. This can include an address, network, source, template, transaction hash,
              and deployment time.
            </li>
            <li>
              Workspace names, application descriptions, release documentation, membership wallet
              addresses, and operational audit events when you maintain an application. Workspace
              membership restricts access to project records; it does not make public blockchain
              data private.
            </li>
            <li>
              Registered agent requests when you use a review link. The bounded source and arguments
              are stored in Redis for at most ten minutes, with separate review and polling
              capabilities. Never include secrets in a request. An unclaimed request can be reviewed
              again until it expires; a claimed request cannot be executed again through the same
              registration.
            </li>
          </ul>
        </Section>

        <Section title="3. Data Stored In Your Browser">
          <p>Shipyard stores some data in browser storage:</p>
          <ul>
            <li>
              Transaction recovery records, contract references, imported archives, cached source,
              and your appearance, font, and text-size preferences where the application saves them.
            </li>
            <li>A session identifier in sessionStorage for first-party analytics.</li>
            <li>Wallet connection state managed by the wallet and application libraries.</li>
          </ul>
          <p>
            Clear the site data for genshipyard.com to remove browser storage. This does not remove
            data already published to a blockchain or stored by a third-party service.
          </p>
        </Section>

        <Section title="4. Cookies">
          <p>
            Sign-in with Ethereum uses first-party, httpOnly cookies. A short-lived nonce cookie
            supports sign-in. A session cookie supports a signed-in wallet session for up to seven
            days. The operations dashboard at /admin does not require sign-in.
          </p>
          <p>
            The cookies use the secure flag in production and use the same-site policy. Shipyard
            does not use advertising cookies.
          </p>
        </Section>

        <Section title="5. Analytics and Security Data">
          <p>
            The operations dashboard and its analytics and supported record-maintenance APIs are
            public. Anyone with the URL can view the reported events and aggregates and request
            receipt-based reconciliation. Earlier records may contain fields collected under
            previous versions. Salted wallet hashes are pseudonymous, not anonymous; the public
            address search can associate a supplied address with its observation hash.
          </p>
          <p>
            Shipyard sends first-party event data for page views and feature events. An event can
            include an allowed event name, route pattern, network, template, bounded metadata, and a
            browser session identifier. New analytics events exclude query strings, raw contract
            addresses, raw user agents, prompts, source code, and arbitrary error text.
          </p>
          <p>
            The server records a country code when provided by the hosting network, and coarse
            device and browser categories derived from request headers. This is approximate network
            location, not precise physical location. Entry page views can include a referring host;
            referral paths, queries, and credentials are discarded. Earlier records without these
            fields remain unknown. The public analytics dashboard shows aggregate counts and a
            limited event timeline without session identifiers or wallet hashes. Browser sessions
            identify tracked tabs and are not a count of unique people.
          </p>
          <p>
            When a signed-in session is present, the server derives its address from the session
            cookie and hashes it with a server-side salt before storing the event. Client-supplied
            address claims are not used for attribution. The raw wallet address is not stored in the
            analytics event record. If the salt is not configured, the event has no wallet
            attribution.
          </p>
          <p>
            Selected API endpoints receive a client IP address for rate limiting and abuse
            prevention. The application uses this value in rate-limit keys. The analytics event
            record does not store the raw client IP address. Hosting and service providers may
            process IP addresses in their own logs.
          </p>
        </Section>

        <Section title="6. Why We Process Data">
          <ul>
            <li>to provide wallet sign-in and transaction features;</li>
            <li>to generate contracts when you request the AI feature;</li>
            <li>to show public contract and deployment information;</li>
            <li>to show signed-in users their deployment history across devices;</li>
            <li>to measure feature use and improve the service;</li>
            <li>to prevent abuse and protect the service; and</li>
            <li>to maintain, secure, and operate the application.</li>
          </ul>
        </Section>

        <Section title="7. Service Providers">
          <p>Shipyard uses service providers to operate the application:</p>
          <ul>
            <li>
              Cloudflare for the configured production Worker, and Vercel where a deployment remains
              configured;
            </li>
            <li>Supabase for database storage when configured;</li>
            <li>Upstash Redis for rate limits and short-lived relay data when configured;</li>
            <li>OpenRouter for optional AI contract generation;</li>
            <li>
              wallet providers, Reown AppKit, and WalletConnect for wallet discovery and connection;
              and
            </li>
            <li>GenLayer networks and RPC providers for blockchain operations.</li>
          </ul>
          <p>
            Each provider processes data under its own terms and privacy policy. Review those
            policies before you use the related feature.
          </p>
        </Section>

        <Section title="8. Public Blockchain Data">
          <p>
            Blockchain transactions, contract addresses, contract source, and related data can be
            public and permanent. Shipyard cannot delete data from a public blockchain. Do not put
            personal or confidential information in a transaction or contract.
          </p>
        </Section>

        <Section title="9. Retention and Deletion">
          <p>
            Application concerns retain the reporting wallet, exact deployment, category, explanation,
            status and immutable update history. These records are visible to the reporter, recorded
            publisher and appointed moderators. They are not public analytics or proof of wrongdoing.
            Withdrawal closes a report and preserves its history. No automatic report-history deletion
            is configured. Do not submit secrets or private personal information in a report.
          </p>
          <p>
            Private workspace incident reports can contain a title, description, severity, publisher
            assignment, linked application or release, and recorded transaction evidence. Updates
            and privileged workspace changes are retained in immutable history accessible to current
            members. No automatic incident or audit-history deletion schedule is configured. History
            export provides bounded files with explicit coverage; removing membership stops future
            access and does not erase earlier reports or updates.
          </p>
          <p>
            Workspace webhooks send selected release and recorded transaction facts to receivers
            registered by a workspace publisher. Receiver URLs, selected events, and delivery
            outcomes are visible to workspace members. Signing secrets are encrypted and shown in
            plaintext only during creation. Delivery and attempt history is eligible for removal
            after thirty days through scheduled cleanup. Removed receiver settings are eligible for
            deletion after thirty days once their delivery history is removed. Pausing skips new
            events; removing a receiver stops queued delivery and clears its encrypted secret.
            Neither action recalls requests already in flight or data retained by a receiver.
          </p>
          <p>
            Public decision receipts can retain transaction calldata, result bytes, transferred
            value, and qualified aggregate fee settlement. At most eight distinct terminal receipt
            snapshots are kept per transaction. They remain with the transaction record; no
            automatic receipt deletion schedule is currently configured. Complete validator
            receipts, reasoning, configuration, and contract storage snapshots are excluded.
          </p>
          <p>
            Saved collections and watch preferences are associated with your signed-in wallet.
            In-app alerts cover terminal transaction evidence recorded by Shipyard for watched
            deployment identities. They are visible for ninety days, with a limit of five hundred
            retained records per wallet and fifty new alerts per hour. Delivery-limit suppression is
            counted and disclosed in the inbox. Older alert records are removed when new watched
            observations are processed and by configured scheduled cleanup; scheduling is qualified
            separately. Stopping a watch prevents future matching delivery and does not recall
            existing alerts. These alerts are not email or webhook subscriptions.
          </p>
          <p>
            Registered handoff payloads and capability records expire after at most ten minutes. On
            completion, the stored request payload and review capability are removed; the public
            result is removed when consumed or when the original expiry is reached. A review
            capability may also remain in this tab’s session storage until the tab or its site data
            is cleared.
          </p>
          <p>
            Application releases and workspace audit entries are append only. They remain stored
            until a documented retention or deletion process is applied. The current interface
            exports recent records and does not offer self-service deletion of immutable release
            history. Removing membership stops future access and does not delete earlier audit
            entries or blockchain records.
          </p>
          <p>
            Browser data remains until you clear it or the application removes it. Server data
            remains according to the configuration of Shipyard and its service providers. The
            current application does not publish one fixed retention period for all server records.
          </p>
          <p>
            Contact the project through the repository for a privacy question or a request about
            data held by the service. We may need information that identifies the relevant record.
            Do not send private keys, passwords, or other sensitive information.
          </p>
        </Section>

        <Section title="10. Your Choices and Rights">
          <p>
            You can disconnect your wallet, clear browser storage, avoid the AI feature, and use
            content blockers. These actions can limit some features but do not require you to share
            private keys or seed phrases.
          </p>
          <p>
            Privacy laws in your location may give you rights to access, correct, delete, restrict,
            or object to some processing. The available rights and response requirements depend on
            the applicable law and on the data involved.
          </p>
        </Section>

        <Section title="11. Children">
          <p>
            Shipyard is an application for working with GenLayer contracts. It is not directed to
            children. Do not use the service if you are not allowed to use it under the law that
            applies to you.
          </p>
        </Section>

        <Section title="12. Changes">
          <p>
            We may update this policy when the service or its data practices change. The date above
            shows when we last updated the policy. Review this page before you use the service after
            a change.
          </p>
        </Section>

        <Section title="13. Contact">
          <p>Send privacy questions through the project repository:</p>
          <a href="https://github.com/gaymused/shipyard" target="_blank" rel="noopener noreferrer">
            github.com/gaymused/shipyard
          </a>
          <p>
            Do not post private keys, passwords, or other sensitive information in a public issue.
          </p>
        </Section>
      </div>
    </article>
  )
}
