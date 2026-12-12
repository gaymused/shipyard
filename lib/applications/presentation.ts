import type { RuntimeSchema } from '@/lib/genlayer/validation'

export const MAINTENANCE_STATES = ['active', 'maintenance', 'retired'] as const
export type ApplicationAction = {
  method: string
  label: string
  description: string
  readonly: boolean
  inputs: Array<{ name: string; label: string; help: string; example?: string }>
}
export type ApplicationPresentation = {
  name: string
  purpose: string
  category: string
  maintenance: (typeof MAINTENANCE_STATES)[number]
  maintenanceNote: string
  actions: ApplicationAction[]
}
export type PresentationRecord = {
  revision: number
  publisher: string
  updatedAt: string
  presentation: ApplicationPresentation
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('Use a JSON object for application information.')
  return value as Record<string, unknown>
}
function text(value: unknown, name: string, max: number, required = false, trim = true): string {
  if (
    typeof value !== 'string' ||
    value.length > max ||
    /[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value) ||
    (required && !value.trim())
  )
    throw new Error(
      `${name} must be ${required ? 'nonempty text' : 'text'} up to ${max} characters.`
    )
  return trim ? value.trim() : value
}
function only(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).some((key) => !keys.includes(key)))
    throw new Error('Application information contains unsupported fields.')
}

/** Publisher text cannot override runtime permissions, values, method types, or fees. */
export function parsePresentation(value: unknown): ApplicationPresentation {
  const data = object(value)
  only(data, ['name', 'purpose', 'category', 'maintenance', 'maintenanceNote', 'actions'])
  if (!MAINTENANCE_STATES.includes(data.maintenance as (typeof MAINTENANCE_STATES)[number]))
    throw new Error('Choose active, maintenance, or retired status.')
  if (!Array.isArray(data.actions) || data.actions.length > 12)
    throw new Error('Configure at most twelve application actions.')
  const seen = new Set<string>()
  const actions = data.actions.map((value): ApplicationAction => {
    const item = object(value)
    only(item, ['method', 'label', 'description', 'readonly', 'inputs'])
    const method = text(item.method, 'Method name', 100, true)
    if (!/^[A-Za-z_]\w*$/.test(method) || seen.has(method) || typeof item.readonly !== 'boolean')
      throw new Error('Choose unique public methods with their runtime read/write type.')
    seen.add(method)
    if (!Array.isArray(item.inputs) || item.inputs.length > 24)
      throw new Error('Configure at most twenty-four input labels per action.')
    const names = new Set<string>()
    return {
      method,
      label: text(item.label, 'Action label', 80, true),
      description: text(item.description, 'Action description', 1000),
      readonly: item.readonly,
      inputs: item.inputs.map((value) => {
        const input = object(value)
        only(input, ['name', 'label', 'help', 'example'])
        const name = text(input.name, 'Argument name', 100, true)
        if (!/^[A-Za-z_]\w*$/.test(name) || names.has(name))
          throw new Error('Argument labels must have unique runtime argument names.')
        names.add(name)
        return {
          name,
          label: text(input.label, 'Input label', 100, true),
          help: text(input.help, 'Input explanation', 500),
          ...(input.example !== undefined
            ? { example: text(input.example, 'Input example', 2048, false, false) }
            : {})
        }
      })
    }
  })
  const result = {
    name: text(data.name, 'Application name', 120, true),
    purpose: text(data.purpose, 'Application purpose', 4000, true),
    category: text(data.category, 'Category', 60),
    maintenance: data.maintenance as ApplicationPresentation['maintenance'],
    maintenanceNote: text(data.maintenanceNote, 'Maintenance note', 1000),
    actions
  }
  if (new TextEncoder().encode(JSON.stringify(result)).length > 32768)
    throw new Error('Application information exceeds 32 KiB.')
  return result
}

export function validatePresentationSchema(
  presentation: ApplicationPresentation,
  schema: RuntimeSchema
): void {
  for (const action of presentation.actions) {
    const method = Object.hasOwn(schema.methods, action.method)
      ? schema.methods[action.method]
      : undefined
    if (!method || method.readonly !== action.readonly)
      throw new Error(`Action ${action.method} does not match a current public method.`)
    const names = new Set([...method.params.map(([name]) => name), ...Object.keys(method.kwparams)])
    if (action.inputs.some((input) => !names.has(input.name)))
      throw new Error(
        `Action ${action.method} contains an argument absent from the current runtime schema.`
      )
  }
}
