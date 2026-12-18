import { readFile, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = await readFile(path.join(root, 'client', 'index.js'), 'utf8')
const out = `/* Generated from client/index.js by scripts/build-client.mjs — do not edit by hand. */
window.__ModuleLoader__.load({
  id: "dsh-plugin-library",
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
${source}
    return module.exports
  }
})
`
await writeFile(path.join(root, 'client', 'bundle.js'), out, 'utf8')
console.log(`client/bundle.js written (${out.length} bytes)`)
