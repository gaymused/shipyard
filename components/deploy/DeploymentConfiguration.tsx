'use client'

import { useState } from 'react'
import { useConnection } from 'wagmi'
import { useDeployStore } from '@/hooks/useDeployStore'
import { useDeploy } from '@/hooks/useDeploy'
import { useStudionetTest } from '@/hooks/useStudionetTest'
import { getNetwork } from '@/lib/genlayer/networks'
import { encodeFormInvocation } from '@/lib/genlayer/form-values'
import RuntimeArguments from '@/components/contracts/RuntimeArguments'
import { ConnectButton } from '@/components/wallet/ConnectButton'
import { Button, EmptyState, Notice } from '@/components/ui/Foundation'
import MainnetConfirmDialog from './MainnetConfirmDialog'

export default function DeploymentConfiguration() {
  const {
    contractSource,
    parsedContract,
    constructorArgs,
    selectedNetwork,
    setConstructorArg,
    runtimeCheck,
  } = useDeployStore()
  const { canDeploy, run, deploy, reviewPanel } = useDeploy()
  const test = useStudionetTest()
  const { isConnected } = useConnection()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [inputError, setInputError] = useState<string | null>(null)
  const network = getNetwork(selectedNetwork)
  const busy = ['deploying', 'validating'].includes(deploy.status)
  const schema =
    runtimeCheck?.source === contractSource && runtimeCheck.network === selectedNetwork
      ? runtimeCheck.schema
      : null
  const prepare = (testing = false) => {
    if (!schema || (!testing && !network.writeEnabled)) return
    try {
      encodeFormInvocation(constructorArgs, schema.ctor)
      setInputError(null)
      if (testing) void test.runTest()
      else if (network.isMainnet) setConfirmOpen(true)
      else void run()
    } catch (cause) {
      setInputError(cause instanceof Error ? cause.message : 'Review the constructor arguments.')
    }
  }
  return (
    <div className="sy-stack">
      {reviewPanel}
      {test.reviewPanel}
      <div>
        <p className="sy-eyebrow">03 / CONFIGURE</p>
        <h2>Review, then sign.</h2>
      </div>
      {!parsedContract?.className ? (
        <EmptyState title="Load your source first">
          Upload, paste, or prepare a draft in the source workspace.
        </EmptyState>
      ) : !schema ? (
        <Notice title="Runtime schema required">
          Check the runtime schema in the source workspace to load authoritative constructor fields
          for this environment. Source edits and environment changes require a fresh check.
        </Notice>
      ) : (
        <>
          <RuntimeArguments
            method={schema.ctor}
            values={constructorArgs}
            onChange={setConstructorArg}
            disabled={busy}
          />
          <p className="sy-caption">
            Arguments follow the runtime schema. Fees are reviewed separately before wallet signing,
            and the schema is checked again before submission.
          </p>
        </>
      )}
      {inputError && (
        <Notice title="Review the arguments" error>
          {inputError}
        </Notice>
      )}
      {!network.writeEnabled ? (
        <Notice title="Deployment and fee review unavailable">
          {network.unavailableReason}
        </Notice>
      ) : !isConnected ? (
        <Notice title="Connect to deploy">
          <p>
            Your wallet signs the transaction. Reading and source preparation remain available
            without a connection.
          </p>
          <ConnectButton chainStatus="none" />
        </Notice>
      ) : (
        <Button onClick={() => prepare()} disabled={!canDeploy || busy}>
          {busy ? 'Preparing or tracking deployment…' : 'Review deployment'}
        </Button>
      )}
      {selectedNetwork !== 'studionet' && (
        <div className="sy-stack">
          <Button
            variant="secondary"
            disabled={
              !schema || !isConnected || !test.canTest || test.status === 'deploying' || busy
            }
            onClick={() => prepare(true)}
          >
            {test.status === 'deploying'
              ? 'Preparing Studionet deployment…'
              : 'Deploy a separate Studionet test'}
          </Button>
          <p className="sy-caption">
            This creates another onchain deployment and requires its own fee review. It does not
            test every behavior of your contract.
          </p>
          {test.status === 'success' && test.result && (
            <Notice title="Studionet deployment finalized">
              <p className="sy-break">{test.result.contractAddress}</p>
              <p>
                Execution of the deployment succeeded. Further behavior and security testing remain.
              </p>
            </Notice>
          )}
          {test.status === 'pending' && test.result && (
            <Notice title="Test submission retained">
              Finalization is not yet confirmed. Resume tracking in History.
            </Notice>
          )}
          {test.status === 'error' && test.error && (
            <Notice title="Studionet test unavailable" error>
              {test.error}
            </Notice>
          )}
        </div>
      )}
      <MainnetConfirmDialog
        open={confirmOpen}
        networkName={network.name}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => {
          setConfirmOpen(false)
          void run()
        }}
      />
    </div>
  )
}
