import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

// manifest.json is what Omarchy shows in the bar settings form. It is written
// by hand beside the code, so these tests hold it to the code and the docs.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const read = name => readFileSync(join(root, name), 'utf8')
const manifest = JSON.parse(read('manifest.json'))
const widget = manifest.barWidget
const keys = widget.schema.map(s => s.key)

describe('manifest', () => {
  it('has one default per setting, equal to the form default', () => {
    assert.deepEqual(Object.keys(widget.defaults).sort(), [...keys].sort())
    for (const s of widget.schema) assert.deepEqual(widget.defaults[s.key], s.defaultValue, s.key)
  })

  it('lists exactly the settings BarWidget.qml reads, with the same fallbacks', () => {
    const source = read('BarWidget.qml')
    const reads = [...source.matchAll(/\b(?:setting|flag)\("([A-Za-z]+)",\s*([^)]+)\)/g)]
    assert.deepEqual([...new Set(reads.map(m => m[1]))].sort(), [...keys].sort())
    for (const [, key, fallback] of reads)
      assert.deepEqual(JSON.parse(fallback), widget.defaults[key], `${key}: the fallback in BarWidget.qml is not the manifest default`)
  })

  it('documents every setting in both READMEs', () => {
    for (const file of ['README.md', 'README.pt-BR.md']) {
      const text = read(file)
      for (const key of keys)
        assert.ok(text.includes(`omarchy bar set ${manifest.id} ${key} `), `${file} has no example for ${key}`)
    }
  })

  it('carries the version of the newest CHANGELOG entry', () => {
    const released = [...read('CHANGELOG.md').matchAll(/^## (\d+\.\d+\.\d+)\b/gm)].map(m => m[1])
    assert.ok(released.length > 0)
    assert.equal(manifest.version, released[0])
  })

  // In the bar a click on the text opens the popup and a right click switches
  // between title and lyric (Pill.qml). Three descriptions once said the
  // opposite; any sentence about switching by a click must say right-click.
  it('never says a plain click on the text switches title and lyric', () => {
    const texts = [manifest.description, widget.description, ...widget.schema.map(s => s.description)]
    for (const text of texts) {
      for (const clause of text.split(/[.;:]/)) {
        if (!/switch/i.test(clause) || !/click/i.test(clause)) continue
        if (/popup|lyrics button/i.test(clause) && !/text/i.test(clause)) continue
        assert.match(clause, /right[- ]click/i, `"${clause.trim()}"`)
      }
    }
  })
})
