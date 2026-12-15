import { createServer } from 'node:http'
import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname, isAbsolute } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { crc32 } from 'node:zlib'

const PORT = Number(process.env.PORT ?? 47610)
const ORIGIN = `http://127.0.0.1:${PORT}`
const VPM_TOKEN = 'spike-vpm'
const EXT_TOKEN = 'spike-ext'
const HOP_SECONDS = Number(process.env.HOP_SECONDS ?? 50)

const packages = [
  { name: 'local.spike.basic', title: 'Spike 0: 待ちなし', versions: ['1.0.0', '1.1.0'], mode: 'direct', wait: 0 },
  { name: 'local.spike.direct30', title: 'Spike 1: 30秒保留', versions: ['1.0.0'], mode: 'direct', wait: 30 },
  { name: 'local.spike.direct90', title: 'Spike 2: 90秒保留（失敗する見込み）', versions: ['1.0.0'], mode: 'direct', wait: 90 },
  { name: 'local.spike.redirect150', title: 'Spike 3: 転送で150秒', versions: ['1.0.0'], mode: 'redirect', wait: 150 },
  { name: 'local.spike.redirect420', title: 'Spike 4: 転送で420秒', versions: ['1.0.0'], mode: 'redirect', wait: 420 },
]

function makeZip(files) {
  const locals = []
  const centrals = []
  let offset = 0
  for (const [name, text] of Object.entries(files)) {
    const nameBuf = Buffer.from(name)
    const data = Buffer.from(text)
    const crc = crc32(data)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x800, 6)
    local.writeUInt16LE(0x21, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(data.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(20, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0x800, 8)
    central.writeUInt16LE(0x21, 14)
    central.writeUInt32LE(crc, 16)
    central.writeUInt32LE(data.length, 20)
    central.writeUInt32LE(data.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt32LE(offset, 42)
    locals.push(local, nameBuf, data)
    centrals.push(central, nameBuf)
    offset += local.length + nameBuf.length + data.length
  }
  const centralBuf = Buffer.concat(centrals)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 8)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(centralBuf.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, centralBuf, end])
}

const manifest = (pkg, version) => ({
  name: pkg.name,
  displayName: pkg.title,
  version,
  description: 'ALCOM の待ち時間を調べるためのダミー',
  author: { name: 'spike' },
  unity: '2022.3',
})

const zips = new Map()
for (const pkg of packages) {
  for (const version of pkg.versions) {
    zips.set(`${pkg.name}/${version}`, makeZip({
      'package.json': JSON.stringify(manifest(pkg, version), null, 2),
      'README.md': `${pkg.title} ${version}\n`,
    }))
  }
}

function listing() {
  const out = {}
  for (const pkg of packages) {
    const versions = {}
    for (const version of pkg.versions) {
      versions[version] = {
        ...manifest(pkg, version),
        url: `${ORIGIN}/vpm/${pkg.name}/${version}.zip`,
        zipSHA256: createHash('sha256').update(zips.get(`${pkg.name}/${version}`)).digest('hex'),
      }
    }
    out[pkg.name] = { versions }
  }
  return { name: '段階0の検証', id: 'local.spike.repo', url: `${ORIGIN}/vpm/index.json`, author: 'spike', packages: out }
}

const digest = value => createHash('sha256').update(value).digest()
const authorized = (req, token) => timingSafeEqual(digest(req.headers.authorization ?? ''), digest(`Bearer ${token}`))
const log = (...args) => console.log(new Date().toISOString(), ...args)

async function readJson(req, limit = 16 * 1024) {
  let size = 0
  const chunks = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit) throw Object.assign(new Error('too large'), { status: 413 })
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'))
  }
  catch {
    throw Object.assign(new Error('invalid json'), { status: 400 })
  }
}

async function handleVpm(req, res, url, signal) {
  if (!authorized(req, VPM_TOKEN)) return void res.writeHead(401).end()
  if (url.pathname === '/vpm/index.json') {
    return void res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(listing()))
  }
  const match = url.pathname.match(/^\/vpm\/([\w.]+)\/([\d.]+)\.zip$/)
  const zip = match && zips.get(`${match[1]}/${match[2]}`)
  if (!zip) return void res.writeHead(404).end()

  const pkg = packages.find(p => p.name === match[1])
  const waited = Math.max(0, Number(url.searchParams.get('waited')) || 0)
  const remaining = Math.max(0, pkg.wait - waited)
  log('ZIP', pkg.name, `waited=${waited}`, `remaining=${remaining}`)
  if (pkg.mode === 'redirect' && remaining > HOP_SECONDS) {
    await sleep(HOP_SECONDS * 1000, null, { signal })
    return void res.writeHead(307, { location: `${url.pathname}?waited=${waited + HOP_SECONDS}` }).end()
  }
  await sleep(remaining * 1000, null, { signal })
  res.writeHead(200, { 'content-type': 'application/zip', 'content-length': zip.length }).end(zip)
}

async function handleDownload(req, res) {
  if (req.method !== 'POST') return void res.writeHead(405).end()
  if (!/^chrome-extension:\/\/[a-p]{32}$/.test(req.headers.origin ?? '')) return void res.writeHead(403).end()
  if (!authorized(req, EXT_TOKEN)) return void res.writeHead(401).end()
  const { fileId, path } = await readJson(req)
  const valid = typeof fileId === 'string' && /^\d+$/.test(fileId)
    && typeof path === 'string' && isAbsolute(path) && !path.startsWith('\\\\')
    && ['.zip', '.unitypackage'].includes(extname(path).toLowerCase())
  if (!valid) return void res.writeHead(400).end()
  const info = await stat(path).catch(() => null)
  if (!info?.isFile()) return void res.writeHead(404).end()

  const hash = createHash('sha256')
  await pipeline(createReadStream(path), hash)
  const sha256 = hash.digest('hex')
  log('DOWNLOAD', `fileId=${fileId}`, `bytes=${info.size}`, `sha256=${sha256}`, req.headers.origin)
  res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ bytes: info.size, sha256 }))
}

const server = createServer(async (req, res) => {
  const startedAt = Date.now()
  const closed = new AbortController()
  let url
  res.on('close', () => {
    closed.abort()
    log(res.writableFinished ? 'DONE' : 'CLIENT-CLOSED', req.method, url?.pathname, `${((Date.now() - startedAt) / 1000).toFixed(1)}s`, res.statusCode)
  })
  try {
    url = new URL(req.url, ORIGIN)
    if (req.headers.host !== `127.0.0.1:${PORT}`) return void res.writeHead(403).end()
    if (url.pathname.startsWith('/vpm/')) return await handleVpm(req, res, url, closed.signal)
    if (url.pathname === '/ext/download') return await handleDownload(req, res)
    res.writeHead(404).end()
  }
  catch (error) {
    if (error.name === 'AbortError') return
    if (!error.status) log('ERROR', error)
    if (!res.headersSent) res.writeHead(error.status ?? 500)
    res.end()
  }
})

server.on('error', (error) => {
  console.error(error.code === 'EADDRINUSE' ? `ポート ${PORT} は使用中です` : error)
  process.exit(1)
})
server.listen(PORT, '127.0.0.1', () => {
  log('LISTEN', ORIGIN)
  log('ADD-REPO', `vcc://vpm/addRepo?url=${encodeURIComponent(`${ORIGIN}/vpm/index.json`)}&headers[]=${encodeURIComponent(`Authorization:Bearer ${VPM_TOKEN}`)}`)
})
