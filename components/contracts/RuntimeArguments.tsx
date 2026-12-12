'use client'

import { useId } from 'react'
import type { ContractMethodBase } from 'genlayer-js/types'

export default function RuntimeArguments({
  method,
  values,
  onChange,
  disabled = false,
  labels
}: {
  method: ContractMethodBase
  values: Readonly<Record<string, string>>
  onChange: (name: string, value: string) => void
  disabled?: boolean
  labels?: ReadonlyArray<{ name: string; label: string; help: string; example?: string }>
}) {
  const prefix = useId()
  const fields = [
    ...method.params.map(([name, schema]) => ({ name, schema, keyword: false })),
    ...Object.entries(method.kwparams).map(([name, schema]) => ({ name, schema, keyword: true }))
  ]
  if (!fields.length) return <p className="sy-caption">This method has no arguments.</p>
  return (
    <div className="sy-stack">
      {fields.map((field, index) => {
        const id = `${prefix}-${index}`,
          complex =
            typeof field.schema === 'object' ||
            ['array', 'dict', 'null', 'any'].includes(String(field.schema))
        const type = typeof field.schema === 'string' ? field.schema : JSON.stringify(field.schema)
        const custom = labels?.find((item) => item.name === field.name)
        return (
          <div key={field.name} className="sy-field">
            <label htmlFor={id}>
              {custom?.label ?? field.name}
              {field.keyword ? ' · keyword' : ''}
            </label>
            {field.schema === 'bool' ? (
              <select
                id={id}
                disabled={disabled}
                value={values[field.name] ?? ''}
                onChange={(event) => onChange(field.name, event.target.value)}
                aria-describedby={`${id}-hint`}
              >
                <option value="">Choose a value</option>
                <option value="true">True</option>
                <option value="false">False</option>
              </select>
            ) : complex ? (
              <textarea
                id={id}
                rows={3}
                maxLength={32_768}
                disabled={disabled}
                value={values[field.name] ?? ''}
                onChange={(event) => onChange(field.name, event.target.value)}
                aria-describedby={`${id}-hint`}
                placeholder={field.schema === 'null' ? 'null' : 'JSON value'}
              />
            ) : (
              <input
                id={id}
                type="text"
                inputMode={field.schema === 'int' ? 'numeric' : undefined}
                maxLength={32_768}
                disabled={disabled}
                value={values[field.name] ?? ''}
                onChange={(event) => onChange(field.name, event.target.value)}
                aria-describedby={`${id}-hint`}
                autoComplete="off"
                spellCheck={false}
              />
            )}
            <p id={`${id}-hint`}>
              {custom?.help && <>{custom.help} </>}
              Runtime type: <span className="sy-schema-type">{type}</span>
              {complex
                ? '. Use JSON. Quote large integers to retain every digit.'
                : field.schema === 'int'
                  ? '. Enter a whole number; all digits are preserved.'
                  : field.schema === 'address'
                    ? '. Enter the full 0x address.'
                    : field.schema === 'bytes'
                      ? '. Enter even-length 0x hexadecimal bytes.'
                      : ''}
            </p>
            {custom?.example !== undefined && (
              <button
                type="button"
                className="sy-text-link"
                disabled={disabled}
                onClick={() => onChange(field.name, custom.example!)}
              >
                Use publisher example:{' '}
                {custom.example.length > 60 ? custom.example.slice(0, 60) + '…' : custom.example}
              </button>
            )}
          </div>
        )
      })}
    </div>
  )
}
