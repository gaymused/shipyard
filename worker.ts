import handler from 'vinext/server/fetch-handler'

interface ShipyardEnv {
  CRON_SECRET: string
}

type WorkerContext = Parameters<typeof handler.fetch>[2]
interface CronController {
  scheduledTime: number
  cron: string
  noRetry(): void
}

const shipyardWorker = {
  async fetch(request: Request, env: ShipyardEnv, ctx: WorkerContext) {
    const response = await handler.fetch(request, env, ctx)
    // Deliver complete document markup before React hydrates streamed boundaries.
    // API, asset, and RSC responses retain their original streaming behavior.
    if (response.headers.get('content-type')?.includes('text/html')) {
      const body = await response.text()
      const headers = new Headers(response.headers)
      headers.delete('content-length')
      return new Response(body, { status: response.status, statusText: response.statusText, headers })
    }
    return response
  },

  async scheduled(controller: CronController, env: ShipyardEnv, ctx: WorkerContext) {
    // This stays in-process through vinext's handler, but must use the canonical
    // host so production host-enforcement middleware does not turn it into a 308.
    const job =
      controller.cron === '* * * * *'
        ? 'webhooks'
        : controller.cron === '10 0 * * *'
          ? 'rollup'
          : null
    if (!job) throw new Error('Unsupported Shipyard schedule')
    if (!env.CRON_SECRET) throw new Error('Scheduled job authentication is not configured')
    const request = new Request(`https://genshipyard.com/api/cron/${job}`, {
      headers: { authorization: `Bearer ${env.CRON_SECRET}` }
    })
    const response = await handler.fetch(request, env, ctx)
    if (!response.ok) {
      throw new Error(`Scheduled ${job} job failed with status ${response.status}`)
    }
    if (job === 'rollup') {
      let result: Record<string, unknown>
      try {
        result = await response.json()
        if (!result || typeof result !== 'object' || result.ok !== true) throw new Error()
      } catch {
        throw new Error('Scheduled rollup job returned an invalid completion record')
      }
      const incomplete = ['records', 'retention', 'alertRetention', 'addressIndex'].filter(
        (name) => {
          const part = result[name]
          return (
            !part ||
            typeof part !== 'object' ||
            Array.isArray(part) ||
            ('unavailable' in part && part.unavailable === true) ||
            ('skipped' in part && part.skipped === true) ||
            ('errors' in part && typeof part.errors === 'number' && part.errors > 0) ||
            (name === 'addressIndex' &&
              'reason' in part &&
              typeof part.reason === 'string' &&
              part.reason.length > 0)
          )
        }
      )
      if (incomplete.length)
        throw new Error(`Scheduled rollup job incomplete: ${incomplete.join(', ')}`)
    }
  }
}

export default shipyardWorker
