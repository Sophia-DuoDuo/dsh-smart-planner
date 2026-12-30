import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()
const fail = (message) => { console.error(`FAIL: ${message}`); process.exitCode = 1 }
const ok = (message) => console.log(`OK: ${message}`)
const exists = (rel) => fs.existsSync(path.join(root, rel))

const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
if (!pkg.name || pkg.private) fail('package.json must expose a public package name')
if (!pkg.version || !/^\d+\.\d+\.\d+$/.test(pkg.version)) fail(`invalid package version: ${pkg.version}`)

const required = [
  'index.js', 'client.js', 'cordis.patch.yml', 'package.json',
  'locale/zh.json', 'locale/en.json', 'docs/DETAIL.md',
  'icon.svg', 'assets/icon-180.png', 'README.md', 'LICENSE',
]
for (const rel of required) if (!exists(rel)) fail(`missing required file: ${rel}`)
if (pkg.files && !pkg.files.includes('index.js')) fail('package.json files[] does not include index.js')
for (const [key, target] of Object.entries(pkg.exports || {})) {
  if (target.includes('*')) continue
  const rel = target.replace(/^\.\//, '')
  if (!exists(rel)) fail(`exports['${key}'] points to missing file: ${target}`)
}

const client = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
const match = client.match(/__ModuleLoader__\.load\(\{\s*id:\s*['"]([^'"]+)['"]/)
if (!match) fail('client.js: cannot find __ModuleLoader__.load id')
else if (match[1] !== pkg.name) fail(`market client id mismatch: package=${pkg.name}, client=${match[1]}`)
else ok(`market client id: ${match[1]}`)

const patch = fs.readFileSync(path.join(root, 'cordis.patch.yml'), 'utf8')
const rowName = (patch.match(/^\s*name:\s*['"]?([^'"\n#]+)['"]?\s*$/m) || [])[1]
if (rowName !== pkg.name) fail(`bundle patch row name mismatch: package=${pkg.name}, cordis.patch.yml=${rowName}`)
else ok(`bundle patch row name: ${rowName}`)

const market = fs.readFileSync(path.join(root, 'market-entry.yml'), 'utf8')
const tarball = (market.match(/^\s*tarball:\s*(\S+)/m) || [])[1] || ''
const expectedTarball = `dsh-smart-planner-${pkg.version}.tgz`
if (!tarball.endsWith(expectedTarball)) fail(`market-entry tarball mismatch: expected *${expectedTarball}, got ${tarball || '(empty)'}`)
else ok(`market tarball: ${expectedTarball}`)
if (!market.includes(`Sophia-DuoDuo/${pkg.name}`)) fail('market-entry owner/name mismatch')

for (const lang of ['zh', 'en']) {
  const loc = JSON.parse(fs.readFileSync(path.join(root, `locale/${lang}.json`), 'utf8'))
  if (!loc.meta?.title || !loc.meta?.description || !loc.meta?.detail) fail(`locale/${lang}.json meta incomplete`)
  if (!exists(loc.meta.detail)) fail(`locale/${lang}.json detail missing: ${loc.meta.detail}`)
}

for (const rel of ['client.js', 'index.js', 'cordis.patch.yml', 'package.json']) {
  const text = fs.readFileSync(path.join(root, rel), 'utf8')
  if (text.includes('@local/smart-planner')) fail(`${rel} still contains local module id @local/smart-planner`)
}

if (!process.exitCode) console.log(`ALL MARKET CHECKS PASSED for ${pkg.name}@${pkg.version}`)
