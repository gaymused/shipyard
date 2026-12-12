/** Vinext's inline navigation bootstrap is outside the React document tree.
 * Its state must initialize, but its DOM node must not enter hydration traversal.
 */
export function finalizeDocumentBootstrap(html: string): string {
  return html.replace(/<script>([\s\S]*?)<\/script>/g, (script, source: string) => {
    if (!source.startsWith('Object.assign(((self[Symbol.for("vinext.navigationRuntime")]') || !source.includes('params:') || source.endsWith(';document.currentScript?.remove()')) return script
    return `<script>${source};document.currentScript?.remove()</script>`
  })
}
