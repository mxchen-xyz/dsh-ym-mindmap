/**
 * dsh-ym-mindmap — 插件版本号唯一来源（读 package.json，避免手写常量漂移）。
 *
 * 原来 routes.js 的 VERSION 与 state/config.js 的 version 各自写死 '1.0.5'，
 * 而 package.json 已到 1.0.7（dev 为 1.0.7-dev.0）→ 三处不一致。
 * 现在统一从这里取，发布时只需改 package.json 的 version。
 */
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
// src/host/version.js → ../../package.json
const pkgPath = join(here, '..', '..', 'package.json')

let version = '0.0.0-unknown'
try {
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  if (typeof pkg.version === 'string' && pkg.version.trim()) version = pkg.version
} catch {
  /* 读不到 package.json（理论上不会）→ 保持占位值，不让模块加载失败 */
}

/** 当前插件版本（来自 package.json 的 version）。 */
export const VERSION = version
