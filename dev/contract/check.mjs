// Compares dev/contract/canto.json with the contract Canto publishes in its
// doc/VisualBridge.md: the fields of a state frame (the names and value types
// of its JSON example, never its values) and the D-Bus names of the like call. Canto's own check (scripts/checks/check-bridge-doc.py)
// keeps that document equal to Canto's code; this one keeps the widget's copy
// equal to the document. Together: a field or a name cannot change in Canto
// without a check failing here.
//
//   node dev/contract/check.mjs [CANTO_DIR] [--update]
//
// CANTO_DIR is a checkout of github.com/gusthanks/canto (default: ../canto,
// beside this repository). --update rewrites dev/contract/canto.json from it;
// run the tests after that and read what changed. No dependencies, no network.
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, resolve } from 'node:path'
import { isDeepStrictEqual } from 'node:util'

const here = dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const update = args.includes('--update')
const cantoDir = resolve(args.find(a => !a.startsWith('--')) || join(here, '..', '..', '..', 'canto'))
const contractPath = join(here, 'canto.json')

function fail(message) {
  console.error('contract: ' + message)
  process.exit(1)
}

let doc
try { doc = readFileSync(join(cantoDir, 'doc', 'VisualBridge.md'), 'utf8') }
catch (e) { fail(`no doc/VisualBridge.md in ${cantoDir} (pass the path of a Canto checkout)`) }

const block = /```json\n([\s\S]*?)\n```/.exec(doc)
if (!block) fail('doc/VisualBridge.md has no ```json example')
let example
try { example = JSON.parse(block[1]) } catch (e) { fail('the JSON example in doc/VisualBridge.md does not parse') }

function dbusLine(label) {
  const m = new RegExp('^' + label + '\\s+(\\S+)\\s*$', 'm').exec(doc)
  if (!m) fail(`doc/VisualBridge.md has no "${label}" line in its D-Bus block`)
  return m[1]
}
const dbus = {
  bus: dbusLine('bus name'),
  object: dbusLine('object'),
  interface: dbusLine('interface'),
  method: dbusLine('method').replace(/\(\)$/, '')
}

let version = ''
try { version = (/^\s*version:\s*'([^']+)'/m.exec(readFileSync(join(cantoDir, 'meson.build'), 'utf8')) || [])[1] || '' } catch (e) {}

// Field names and value types only: the example's track and lyric stay in Canto.
function shape(value) {
  if (Array.isArray(value)) return 'array'
  if (value && typeof value === 'object') {
    const out = {}
    for (const key of Object.keys(value)) out[key] = shape(value[key])
    return out
  }
  return value === null ? 'null' : typeof value
}
const fields = shape(example)

const current = JSON.parse(readFileSync(contractPath, 'utf8'))
const same = isDeepStrictEqual(current.bridge_fields, fields) && isDeepStrictEqual(current.dbus, dbus)

if (update) {
  const next = { ...current, canto_version: version || current.canto_version, bridge_fields: fields, dbus }
  writeFileSync(contractPath, JSON.stringify(next, null, 2) + '\n')
  console.log(same ? 'contract: already up to date' : `contract: dev/contract/canto.json rewritten from Canto ${version}. Run dev/run.sh test and read the diff.`)
  process.exit(0)
}

if (!same) {
  if (!isDeepStrictEqual(current.bridge_fields, fields)) {
    const keys = o => o && typeof o === 'object' ? Object.keys(o) : []
    const walk = (a, b, where) => {
      for (const k of keys(b)) if (!(k in (a || {}))) console.error(`contract: Canto now documents ${where}${k}`)
      for (const k of keys(a)) if (!(k in (b || {}))) console.error(`contract: Canto no longer documents ${where}${k}`)
      for (const k of keys(a)) {
        if (!(k in (b || {}))) continue
        if (typeof a[k] === 'object' && typeof b[k] === 'object') walk(a[k], b[k], where + k + '.')
        else if (!isDeepStrictEqual(a[k], b[k])) console.error(`contract: ${where}${k} was ${JSON.stringify(a[k])}, Canto now documents ${JSON.stringify(b[k])}`)
      }
    }
    walk(current.bridge_fields, fields, '')
  }
  if (!isDeepStrictEqual(current.dbus, dbus)) console.error(`contract: the D-Bus names differ: Canto says ${JSON.stringify(dbus)}`)
  fail(`Canto ${version} and this widget disagree. If the change in Canto is intended: node dev/contract/check.mjs ${cantoDir} --update, then dev/run.sh test.`)
}
console.log(`contract: dev/contract/canto.json matches Canto ${version} (${Object.keys(fields).length} fields, ${dbus.interface}.${dbus.method})`)
