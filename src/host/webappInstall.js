/**
 * dsh-ym-mindmap — draw.io webapp 安装器（首次使用下载，参考接单版思路重写）。
 *
 * 职责：把官方 draw.war 下载 → SHA256 校验 → 解压（跳过 WEB-INF/META-INF）→
 * 原子换入 <DSH_HOME>/storages/dsh-ym-mindmap/webapp，并写 .installed.json 标记。
 * 之后 serveRuntime 直接从 webapp 目录提供静态资源，完全离线。
 *
 * 多源依次尝试（首选 Gitee 自托管，兜底 GitHub 直连 + ghproxy 系），每个源下载后都校验 hash，
 * 失败自动换下一个源。单例并发：多个 viewer 同时触发只跑一次下载，其余共享进度。
 */
import { createHash, randomBytes } from 'node:crypto'
import { createWriteStream } from 'node:fs'
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import AdmZip from 'adm-zip'

/** 固定版本与 hash——绝不运行时解析 latest，防上游被替换后静默变成别人的编辑器。 */
export const DRAWIO_VERSION = 'v33.0.2'
export const DRAWIO_SHA256 = 'dc0f260e0b5552407a9f41713947e3c0a900b1b4af8c7a657b4e978c062a959c'
export const DRAWIO_WAR_BYTES = 54_910_042

/** 下载源依次尝试：Gitee 自托管（国内直连最快）→ GitHub 官方 → ghproxy 系加速。 */
export const DEFAULT_SOURCES = [
  'https://gitee.com/ym0609/drawio/releases/download/33.0.2/draw.war',
  `https://github.com/jgraph/drawio/releases/download/${DRAWIO_VERSION}/draw.war`,
  `https://ghproxy.net/https://github.com/jgraph/drawio/releases/download/${DRAWIO_VERSION}/draw.war`,
  `https://gh-proxy.com/https://github.com/jgraph/drawio/releases/download/${DRAWIO_VERSION}/draw.war`,
]

/** war 顶层目录里属于 Java webapp 的部分，不提供给编辑器。 */
const SKIPPED_TOP_LEVEL = new Set(['web-inf', 'meta-inf'])

/** <DSH_HOME>/storages/dsh-ym-mindmap —— harness home，不是工作区。 */
export function resolveDshHome(env = process.env) {
  const fromEnv = env['DSH_HOME']
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') return fromEnv.trim()
  return join(homedir(), '.dsh')
}

/**
 * @typedef {object} WebappStatus
 * @property {'missing'|'downloading'|'verifying'|'extracting'|'ready'|'error'} phase
 * @property {boolean} ready
 * @property {string} version
 * @property {number} received
 * @property {number} total
 * @property {string} webappRoot
 * @property {string=} message
 * @property {string=} installedAt
 */

/** @typedef {{url:string, sha256:string, version:string, expectedBytes:number}} WebappSource */

/** 生成下载源列表（允许配置里写 {version} 占位）。 */
export function sourcesFor(version, sha256, expectedBytes, extra = []) {
  return extra.concat(DEFAULT_SOURCES).map((url) => ({
    url: url.replace(/\{version\}/g, version),
    sha256,
    version,
    expectedBytes,
  }))
}

/**
 * 下载并解压 drawio webapp 到 <dshHome>/storages/dsh-ym-mindmap/webapp。
 * 单例安装：所有调用者观察同一进度快照；解压树先建在 .extract-<nonce> 再 rename 换入，
 * 中断不会留下半成品。
 */
export class WebappInstaller {
  /** @param {{root?:string, sources?:WebappSource[]}} [options] */
  constructor(options = {}) {
    this.root = options.root ?? join(resolveDshHome(), 'storages', 'dsh-ym-mindmap')
    this.webappRoot = join(this.root, 'webapp')
    this.#markerPath = join(this.root, '.installed.json')
    this.#sources = options.sources ?? sourcesFor(DRAWIO_VERSION, DRAWIO_SHA256, DRAWIO_WAR_BYTES)
    this.#total = this.#sources[0]?.expectedBytes ?? DRAWIO_WAR_BYTES
  }

  root
  webappRoot
  #sources
  #markerPath
  #phase = 'missing'
  #received = 0
  #total
  #message = undefined
  #installedAt = undefined
  #running = undefined
  #probed = false

  /** 当前进度；每进程只探测一次标记文件。 @returns {Promise<WebappStatus>} */
  async status() {
    if (!this.#probed) await this.#probe()
    return this.#snapshot()
  }

  /**
   * 未就绪时启动（或加入）一次安装。立即返回当前快照——调用方轮询 status。
   * @returns {Promise<WebappStatus>}
   */
  async ensure() {
    const current = await this.status()
    if (current.ready || current.phase === 'downloading' || current.phase === 'verifying' || current.phase === 'extracting') {
      return current
    }
    if (this.#running === undefined) {
      this.#running = this.#install()
        .catch(() => {
          // 失败已反映在快照里；调用方轮询 status 看到 error + message。
        })
        .finally(() => {
          this.#running = undefined
        })
    }
    return this.#snapshot()
  }

  #snapshot() {
    const base = {
      phase: this.#phase,
      ready: this.#phase === 'ready',
      version: this.#sources[0]?.version ?? DRAWIO_VERSION,
      received: this.#received,
      total: this.#total,
      webappRoot: this.webappRoot,
    }
    return {
      ...base,
      ...(this.#message === undefined ? {} : { message: this.#message }),
      ...(this.#installedAt === undefined ? {} : { installedAt: this.#installedAt }),
    }
  }

  /** 标记存在、版本匹配、且 index.html 真的在磁盘上？ */
  async #probe() {
    this.#probed = true
    try {
      const marker = JSON.parse(await readFile(this.#markerPath, 'utf8'))
      if (marker.version !== (this.#sources[0]?.version ?? DRAWIO_VERSION) || marker.sha256 !== (this.#sources[0]?.sha256 ?? DRAWIO_SHA256)) {
        this.#phase = 'missing'
        return
      }
      const info = await stat(join(this.webappRoot, 'index.html'))
      if (!info.isFile()) {
        this.#phase = 'missing'
        return
      }
      this.#phase = 'ready'
      this.#installedAt = marker.installedAt
      this.#total = typeof marker.warBytes === 'number' && marker.warBytes > 0 ? marker.warBytes : (this.#sources[0]?.expectedBytes ?? DRAWIO_WAR_BYTES)
      this.#received = this.#total
    } catch {
      this.#phase = 'missing'
    }
  }

  async #install() {
    await mkdir(this.root, { recursive: true })
    const nonce = randomBytes(6).toString('hex')
    const warPath = join(this.root, `.download-${nonce}.war`)
    const extractDir = join(this.root, `.extract-${nonce}`)
    this.#message = undefined

    try {
      this.#phase = 'downloading'
      this.#received = 0
      this.#total = this.#sources[0]?.expectedBytes ?? DRAWIO_WAR_BYTES
      const outcome = await this.#downloadAll(warPath)
      const warBytes = (await stat(warPath)).size

      this.#phase = 'verifying'
      if (outcome.sha256 !== (this.#sources[0]?.sha256 ?? DRAWIO_SHA256)) {
        throw new Error(`资源包校验失败：期望 sha256 ${this.#sources[0]?.sha256 ?? DRAWIO_SHA256}，实际 ${outcome.sha256}`)
      }

      this.#phase = 'extracting'
      await mkdir(extractDir, { recursive: true })
      const extracted = await extractWebapp(warPath, extractDir)

      await this.#swapIn(extractDir, nonce)

      const installedAt = new Date().toISOString()
      /** @type {import('node:fs').PathLike} */
      const marker = {
        version: this.#sources[0]?.version ?? DRAWIO_VERSION,
        source: outcome.source,
        sha256: outcome.sha256,
        warBytes,
        webappBytes: extracted.bytes,
        files: extracted.files,
        rootPrefix: extracted.rootPrefix,
        installedAt,
      }
      await writeFile(this.#markerPath, JSON.stringify(marker, null, 2), 'utf8')
      this.#installedAt = installedAt
      this.#phase = 'ready'
      this.#received = warBytes
    } catch (error) {
      this.#phase = 'error'
      this.#message = `${errorMessage(error)}（已尝试 ${this.#sources.length} 个下载源）`
      // 清理半成品
      try { await rm(warPath, { force: true }) } catch { /* ignore */ }
      try { await rm(extractDir, { recursive: true, force: true }) } catch { /* ignore */ }
    }
  }

  /** 依次尝试每个源；任一源下载完成即返回（hash 校验在 install 里统一做）。 */
  async #downloadAll(target) {
    let lastError = 'no sources'
    for (const source of this.#sources) {
      try {
        const sha256 = await this.#downloadOne(source, target)
        return { sha256, source: source.url }
      } catch (error) {
        lastError = `${source.url} → ${errorMessage(error)}`
      }
    }
    throw new Error(`所有下载源都失败：${lastError}`)
  }

  async #downloadOne(source, target) {
    const response = await fetch(source.url, { redirect: 'follow' })
    if (!response.ok) {
      throw new Error(`HTTP ${String(response.status)} ${response.statusText || ''}`.trim())
    }
    if (response.body === null) {
      throw new Error('响应没有正文')
    }
    const declared = Number(response.headers.get('content-length') ?? '')
    if (Number.isFinite(declared) && declared > 0) this.#total = declared

    const hash = createHash('sha256')
    const meter = new Transform({
      transform: (chunk, _encoding, callback) => {
        hash.update(chunk)
        this.#received += chunk.byteLength
        callback(null, chunk)
      },
    })
    const body = Readable.fromWeb(/** @type {any} */ (response.body))
    await pipeline(body, meter, createWriteStream(target))
    return hash.digest('hex')
  }

  /** 原子替换 webapp/ 目录：rename 旧的走 .old-<nonce>，失败回滚。 */
  async #swapIn(extractDir, nonce) {
    const target = this.webappRoot
    const previous = `${target}.old-${nonce}`
    let displaced = false
    try {
      await rename(target, previous)
      displaced = true
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT') throw error
    }
    try {
      await rename(extractDir, target)
    } catch (error) {
      // 尽力回滚，避免失败的换入毁掉一个还能用的旧安装
      if (displaced) await rename(previous, target).catch(() => undefined)
      throw error
    }
    if (displaced) await rm(previous, { recursive: true, force: true }).catch(() => undefined)
  }
}

/**
 * 从 draw.war 解压编辑器。
 * 布局自适应：war 可能把 webapp 放在 zip 根（今天 jgraph 的做法）或 webapp/ 子目录，
 * 以最浅的 index.html 定根，所有条目 rebase 到它下面。
 */
export async function extractWebapp(warPath, targetDir) {
  const zip = new AdmZip(warPath)
  const entries = zip.getEntries()

  let rootPrefix
  let bestDepth = Number.POSITIVE_INFINITY
  for (const entry of entries) {
    if (entry.isDirectory) continue
    const name = entry.entryName
    if (!/(^|[/\\])index\.html$/iu.test(name)) continue
    const depth = name.split('/').length
    if (depth < bestDepth) {
      bestDepth = depth
      rootPrefix = name.slice(0, name.length - 'index.html'.length)
    }
  }
  if (rootPrefix === undefined) {
    throw new Error('draw.war 内找不到 index.html，无法确定编辑器资源根目录')
  }

  let files = 0
  let bytes = 0
  for (const entry of entries) {
    if (entry.isDirectory) continue
    const name = entry.entryName
    if (!name.startsWith(rootPrefix)) continue
    const relative = name.slice(rootPrefix.length)
    if (relative === '') continue

    const segments = relative.split('/')
    // zip-slip 防护：条目必须是普通相对段
    if (segments.some(segment => segment === '' || segment === '.' || segment === '..')) continue
    const top = segments[0]
    if (top !== undefined && SKIPPED_TOP_LEVEL.has(top.toLowerCase())) continue

    const data = entry.getData()
    const target = join(targetDir, ...segments)
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, data)
    files += 1
    bytes += data.byteLength
  }

  return { files, bytes, rootPrefix }
}

function errorMessage(error) {
  return error instanceof Error ? error.message : String(error)
}
