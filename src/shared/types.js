/**
 * dsh-ym-mindmap — 共享类型（JSDoc 注释形态，纯 JS）。
 *
 * @typedef {{ kind: 'local', path: string, title?: string, preview?: string, mtimeMs?: number, size?: number }} LocalDocRef
 * @typedef {{ kind: 'url', url: string, title?: string, fetchedAt?: number }} UrlDocRef
 * @typedef {LocalDocRef | UrlDocRef} DocRef
 * @typedef {{ sessionId: string, title?: string }} SessionRef
 * @typedef {{ mapId: string, title?: string, summary?: string, nodes?: number }} MapRef
 * @typedef {{ id: string, text: string, note: string, markers: string[], children: MMNode[], docRef?: DocRef|null, sessionRef?: SessionRef|null, mapRef?: MapRef|null }} MMNode
 */

export const DOC_KIND = { local: 'local', url: 'url' }
export const SESSION_STATE = ['running', 'pending', 'idle', 'error', 'archived']
