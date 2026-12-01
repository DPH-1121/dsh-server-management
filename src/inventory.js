import { readFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const idPattern = /^[a-z0-9][a-z0-9_-]{0,39}$/
const userPattern = /^[a-zA-Z0-9_][a-zA-Z0-9_.-]{0,63}$/
const dnsLabel = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/
const fields = new Set(['id', 'host', 'port', 'user', 'identityFile'])
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value)

function isHost(host) {
  if (typeof host !== 'string' || host.length > 253 || host.includes('%')) return false
  return isIP(host) !== 0 || host.replace(/\.$/, '').split('.').every(label => dnsLabel.test(label))
}

export function parseInventory(value) {
  if (!isObject(value) || Object.keys(value).length !== 1 || !Array.isArray(value.servers)) {
    throw new Error('清单必须是只含 servers 数组的 JSON 对象。')
  }
  if (value.servers.length > 100) throw new Error('清单最多可登记 100 台服务器。')

  const servers = new Map()
  for (const [index, entry] of value.servers.entries()) {
    const prefix = `清单第 ${index + 1} 项`
    if (!isObject(entry) || Object.keys(entry).some(key => !fields.has(key))) {
      throw new Error(`${prefix}只允许 id、host、port、user、identityFile 字段。`)
    }
    const { id, host, user, port = 22, identityFile } = entry
    if (typeof id !== 'string' || !idPattern.test(id)) throw new Error(`${prefix}的 id 格式无效。`)
    if (servers.has(id)) throw new Error(`${prefix}的 id 重复。`)
    if (!isHost(host)) throw new Error(`${prefix}的 host 必须是主机名、IPv4 或裸 IPv6 地址。`)
    if (typeof user !== 'string' || !userPattern.test(user)) throw new Error(`${prefix}的 user 格式无效。`)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`${prefix}的 port 必须是 1–65535 的整数。`)
    let keyPath
    if (identityFile !== undefined) {
      if (typeof identityFile !== 'string' || /[%\u0000-\u001f\u007f]/u.test(identityFile)) {
        throw new Error(`${prefix}的 identityFile 必须是绝对路径或 ~/ 开头的路径。`)
      }
      keyPath = /^~[\\/]/.test(identityFile) && identityFile.length > 2
        ? join(homedir(), identityFile.slice(2))
        : identityFile
      if (!isAbsolute(keyPath)) throw new Error(`${prefix}的 identityFile 必须是绝对路径或 ~/ 开头的路径。`)
    }
    servers.set(id, { id, host, port, user, identityFile: keyPath })
  }
  return servers
}

export async function loadInventory() {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh')
  const path = join(dshHome, 'server-management', 'servers.json')
  let source
  try {
    source = await readFile(path, 'utf8')
  } catch (error) {
    if (error.code === 'ENOENT') return new Map()
    throw new Error('无法读取 server-management/servers.json，请检查文件权限和类型。')
  }
  let value
  try {
    value = JSON.parse(source.replace(/^\uFEFF/u, ''))
  } catch {
    throw new Error('server-management/servers.json 不是有效的 JSON。')
  }
  return parseInventory(value)
}
