import { RequestError } from '@/lib/server/http'

function id(value: unknown): string {
  if (
    typeof value !== 'string' ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
  )
    throw new RequestError(400, 'Choose a valid collection, recorded deployment, or alert.')
  return value.toLowerCase()
}
export function savedCommand(body: Record<string, unknown>, actor: string) {
  if (body.action === 'collection') {
    if (
      typeof body.name !== 'string' ||
      !body.name.trim() ||
      body.name.length > 80 ||
      /[\u0000-\u001f]/.test(body.name)
    )
      throw new RequestError(400, 'Choose a collection name up to eighty characters.')
    return { fn: 'create_wallet_collection', args: { p_actor: actor, p_name: body.name.trim() } }
  }
  if (body.action === 'save' && body.collectionId === undefined)
    return {
      fn: 'save_default_wallet_deployment',
      args: { p_actor: actor, p_deployment: id(body.deploymentId) }
    }
  if (body.action === 'save') {
    if (typeof body.watch !== 'boolean' || typeof body.remove !== 'boolean')
      throw new RequestError(400, 'Choose whether to watch or remove this saved deployment.')
    return {
      fn: 'save_wallet_deployment',
      args: {
        p_actor: actor,
        p_collection: id(body.collectionId),
        p_deployment: id(body.deploymentId),
        p_watch: body.watch,
        p_remove: body.remove
      }
    }
  }
  if (body.action === 'alert') {
    if (typeof body.dismiss !== 'boolean')
      throw new RequestError(400, 'Choose read or dismiss for this alert.')
    return {
      fn: 'acknowledge_wallet_alert',
      args: { p_actor: actor, p_alert: id(body.alertId), p_dismiss: body.dismiss }
    }
  }
  throw new RequestError(400, 'Choose a supported saved-application action.')
}
