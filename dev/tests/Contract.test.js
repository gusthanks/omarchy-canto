import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// What the widget relies on from Canto, against dev/contract/canto.json: the
// fields of a Visual Bridge frame and the D-Bus names of the like call, as
// Canto documents them. `dev/run.sh contract` compares that file with a Canto
// checkout (CI does it on every push); these tests hold the widget to it.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = (...parts) => readFileSync(join(root, ...parts), 'utf8')
const contract = JSON.parse(read('dev', 'contract', 'canto.json'))
const fields = contract.bridge_fields
const modelSource = read('Model.js')
const mod = { exports: {} }
new Function('module', modelSource)(mod)
const { parseBridge, cantoRank } = mod.exports

describe('contract with Canto', () => {
  it('names a Canto version, the frame fields and the D-Bus call', () => {
    assert.match(contract.canto_version, /^\d+\.\d+\.\d+$/)
    assert.equal(fields.app, 'string')
    assert.equal(typeof fields.track, 'object')
    for (const key of ['bus', 'object', 'interface', 'method'])
      assert.ok(typeof contract.dbus[key] === 'string' && contract.dbus[key].length > 0, key)
  })

  it('the widget reads no frame field that Canto does not document', () => {
    const start = modelSource.indexOf('function parseBridge')
    const body = modelSource.slice(start, modelSource.indexOf('\n}\n', start))
    const top = [...body.matchAll(/\bdata\.([a-z_]+)/g)].map(m => m[1])
    const inTrack = [...body.matchAll(/\btrack\.([a-z_]+)/g)].map(m => m[1])
    const quoted = [...body.matchAll(/"([a-z_]+)" in data/g)].map(m => m[1])
    assert.ok(top.length >= 8 && inTrack.length >= 4, 'parseBridge was not found or changed shape')
    for (const key of [...top, ...quoted]) assert.ok(key in fields, `parseBridge reads ${key}, which is not in the contract`)
    for (const key of inTrack) assert.ok(key in fields.track, `parseBridge reads track.${key}, which is not in the contract`)
  })

  it('reads a frame built from the documented fields', () => {
    const sample = shape => {
      if (shape === 'string') return 'x'
      if (shape === 'number') return 7
      if (shape === 'boolean') return true
      if (shape === 'array') return ['a', 'b']
      const out = {}
      for (const key of Object.keys(shape)) out[key] = sample(shape[key])
      return out
    }
    const frame = { ...sample(fields), app: 'canto' }
    const f = parseBridge(JSON.stringify(frame))
    assert.deepEqual(f, {
      active: true, playing: true, title: 'x', artists: 'a, b', lyric: 'x',
      hasNeighbors: true, previous: 'x', next: 'x', endsInMs: 7, liked: true,
      progressMs: 7, durationMs: 7, updatedAt: 7
    })
  })

  it('the mock frames have the documented fields and types', () => {
    const check = (value, shape, where) => {
      if (value === null) return // every field may be null in a real frame
      if (typeof shape === 'string') {
        const type = Array.isArray(value) ? 'array' : typeof value
        assert.equal(type, shape, where)
        return
      }
      assert.deepEqual(Object.keys(value).sort(), Object.keys(shape).sort(), where)
      for (const key of Object.keys(shape)) check(value[key], shape[key], where + '.' + key)
    }
    for (const file of ['state.json', 'state-short.json'])
      check(JSON.parse(read('dev', 'mock', file)), fields, file)
  })

  it('likes through the D-Bus names Canto documents', () => {
    const source = read('CantoSource.qml')
    const call = /execDetached\(\["busctl"[^\]]*\]\)/.exec(source)
    assert.ok(call, 'the busctl call was not found in CantoSource.qml')
    for (const key of ['bus', 'object', 'interface', 'method'])
      assert.ok(call[0].includes('"' + contract.dbus[key] + '"'), `the like call does not use ${contract.dbus[key]}`)
  })

  it('picks the player on the bus name Canto documents', () => {
    assert.equal(cantoRank({ dbusName: contract.dbus.bus }), 0)
  })
})
