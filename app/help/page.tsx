import Link from 'next/link'
import { Compass, Wallet, History, FolderKanban } from 'lucide-react'
import PublicFrame from '@/components/layout/PublicFrame'
import { createPageMetadata } from '@/lib/metadata/site'

export const metadata = createPageMetadata({ title: 'Help and documentation', description: 'Get started with Shipyard, connect a wallet, and recover a pending transaction.', path: '/help' })

const guides = [
  { href: '/registry', title: 'Find and use an application', Icon: Compass, text: 'Choose an environment, inspect the source, and open a contract to read its public methods.' },
  { href: '/settings', title: 'Connect your wallet', Icon: Wallet, text: 'Open Connect wallet. On desktop, select a browser wallet or scan the WalletConnect QR code. On mobile, choose your wallet from the list.' },
  { href: '/history', title: 'Follow a transaction', Icon: History, text: 'Find its submitted identity and resume tracking. An interrupted connection does not mean the transaction failed.' },
  { href: '/workspaces', title: 'Publish an application', Icon: FolderKanban, text: 'Create a workspace, prepare a source-bound release, and review the environment and action configuration before publishing.' },
]

export default function HelpPage() {
  return <PublicFrame><article className="sy-prose">
    <p className="sy-eyebrow">Help and documentation</p><h1>Make your next step clear.</h1>
    <p>Browse public contracts without signing in. Connect a wallet when you need to submit an action. Private saved items and workspaces require a separate sign-in message.</p>
    <div className="sy-help-grid">{guides.map(({ href, title, Icon, text }) => <Link href={href} key={href}><Icon size={20} aria-hidden="true" /><strong>{title}</strong><p>{text}</p></Link>)}</div>
    <section id="wallets"><h2>Wallet connection and signing</h2><p>Connecting a wallet shares its public address. A sign-in message establishes your session. A transaction approval authorizes an onchain action. Check the domain, environment, account, arguments, and cost in each request.</p><p>If your wallet does not open, return to Shipyard and try the wallet selector again. On desktop, scan the displayed QR code with a compatible mobile wallet. Never share a recovery phrase or private key with Shipyard or in a support report.</p></section>
    <section id="recovery"><h2>A transaction is still pending</h2><p>Open <Link href="/history">Transactions</Link> in the same browser and use the recorded transaction to resume tracking. Check the <Link href="/status">environment status</Link> if reads fail. Avoid repeating a write while its outcome is unresolved. Clearing browser storage removes local transaction recovery records.</p></section>
    <section id="costs"><h2>Understand the cost</h2><p>The amount transferred to a contract, its protocol fee deposit, and wallet gas are separate. Review all three before signing. A successful source or schema check does not establish that a contract is safe or that every execution path will succeed.</p></section>
    <section id="analytics"><h2>Understand activity and rewards</h2><p><Link href="/admin">Analytics</Link> shows observed page views, feature use, and approximate audience information. Earlier country and device data can be unknown. These counts do not establish unique people or finalized transactions.</p><p>Reward inspection is a manual read on supporting contract deployments. Shipyard does not mint its own reward NFT, distribute campaign rewards, or prepare reward claims. Unsupported reward data remains unavailable. No shared payout wallet is required to use Shipyard.</p></section>
    <section id="support"><h2>Get help or report a problem</h2><p><a href="https://github.com/gaymused/shipyard/issues/new">Open an issue on GitHub</a> with the page, browser, environment, steps, and error text. Public issues are visible to everyone. Redact private data and session details. For a vulnerability, follow the <a href="https://github.com/gaymused/shipyard/security/policy">security reporting policy</a>.</p><p>For protocol details, use the <a href="https://docs.genlayer.com">GenLayer documentation</a>. For automated integrations, see <Link href="/skills">Shipyard agent integration</Link> and the <a href="https://github.com/gaymused/shipyard/blob/main/docs/README.md">repository documentation index</a>.</p></section>
  </article></PublicFrame>
}
