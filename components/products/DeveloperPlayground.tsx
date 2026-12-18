'use client'
import { useRef, useState } from 'react'
import { Code2, Copy, FileCode2 } from 'lucide-react'
export const SDK_EXAMPLES = {
  Networks: `import { createShipyardClient } from './packages/sdk/dist/index.js'\n\nconst shipyard = createShipyardClient({\n  baseUrl: 'http://localhost:3000'\n})\n\nconst { catalog } = await shipyard.networks()\nconsole.log(catalog.blockchains)`,
  Capabilities: `import { createShipyardClient } from './packages/sdk/dist/index.js'\n\nconst shipyard = createShipyardClient({ baseUrl: 'http://localhost:3000' })\nconst products = await shipyard.products()\n\n// Inspect availability before building a workflow.\nconsole.log(products.capabilities.bridgeExecution)\n// 'unavailable'\n\nconsole.log(products.routes)\n// []`,
  Observations: `import { createShipyardClient, ShipyardError } from './packages/sdk/dist/index.js'\n\nconst shipyard = createShipyardClient({ baseUrl: 'http://localhost:3000' })\n\ntry {\n  const observation = await shipyard.readBlockchain('genlayer-testnet')\n  console.log(observation.blockNumber)\n  console.log(observation.expiresAt)\n} catch (error) {\n  if (error instanceof ShipyardError) console.error(error.code)\n}`,
}
function Highlight({ code }: { code: string }) {
  return <>{code.split(/('(?:[^']*)'|\/\/[^\n]*|\b(?:import|from|const|await|try|catch|if|instanceof)\b)/g).map((part, index) => <span key={index} className={part.startsWith('//') ? 'dev-comment' : part.startsWith("'") ? 'dev-string' : /^(import|from|const|await|try|catch|if|instanceof)$/.test(part) ? 'dev-keyword' : undefined}>{part}</span>)}</>
}
const exampleNames = Object.keys(SDK_EXAMPLES) as Array<keyof typeof SDK_EXAMPLES>

export default function DeveloperPlayground() {
  const [tab, setTab] = useState<keyof typeof SDK_EXAMPLES>('Networks')
  const [copied, setCopied] = useState('')
  const copyRequest = useRef(0)

  function select(name: keyof typeof SDK_EXAMPLES) {
    copyRequest.current++
    setTab(name)
    setCopied('')
  }

  async function copy() {
    const request = ++copyRequest.current
    setCopied('')
    try {
      await navigator.clipboard.writeText(SDK_EXAMPLES[tab])
      if (request === copyRequest.current) setCopied('Copied')
    } catch {
      if (request === copyRequest.current) setCopied('Copy unavailable. Select the code to copy.')
    }
  }

  return <div className="dev-editor">
    <div className="dev-editor-top">
      <span><Code2 className="dev-icon" aria-hidden="true" /> Example</span>
      <span><FileCode2 className="dev-icon" aria-hidden="true" />shipyard.ts</span>
      <span>TypeScript</span>
    </div>
    <div role="tablist" aria-label="SDK examples" className="dev-tabs">
      {exampleNames.map((name, index) => <button key={name} type="button" role="tab" id={'tab-'+name}
        aria-controls="sdk-example" aria-selected={tab === name} tabIndex={tab === name ? 0 : -1}
        onKeyDown={event => {
          let next: number
          if (event.key === 'ArrowRight') next = (index + 1) % exampleNames.length
          else if (event.key === 'ArrowLeft') next = (index + exampleNames.length - 1) % exampleNames.length
          else if (event.key === 'Home') next = 0
          else if (event.key === 'End') next = exampleNames.length - 1
          else return
          event.preventDefault()
          select(exampleNames[next])
          document.getElementById('tab-'+exampleNames[next])?.focus()
        }}
        onClick={() => select(name)}>{name}</button>)}
    </div>
    <div id="sdk-example" role="tabpanel" aria-labelledby={'tab-'+tab} tabIndex={0}>
      <pre><code><Highlight code={SDK_EXAMPLES[tab]} /></code></pre>
    </div>
    <div className="dev-editor-bottom">
      <span>Read-only examples · no wallet required</span>
      <button type="button" onClick={copy}><Copy className="dev-icon" aria-hidden="true" />Copy code</button>
    </div>
    <p role="status" className="dev-copy-status">{copied}</p>
  </div>
}
