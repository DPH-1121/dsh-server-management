import { loadInventory } from './inventory.js'
import { inspectServer } from './ssh.js'

export const name = 'server-management'
export const inject = ['tools']

const output = {
  schema: { type: 'string' },
  render: (_args, value) => [{ type: 'text', text: value }],
}
const empty = '服务器清单为空。请在 Harness 主机上编辑 $DSH_HOME/server-management/servers.json（默认 ~/.dsh/server-management/servers.json）。'

async function inventoryResult(run) {
  let servers
  try {
    servers = await loadInventory()
  } catch (error) {
    return `服务器清单错误：${error.message}`
  }
  return servers.size ? run(servers) : empty
}

export function apply(ctx) {
  ctx.tools.register({
    name: 'server_list',
    description: '列出用户在 Harness 本机登记的服务器 ID、地址、SSH 端口和账号。仅在用户要求查看或巡检已登记服务器时调用。',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
    output,
    async execute() {
      return inventoryResult(servers => Array.from(servers.values(), ({ id, host, port, user }) =>
        `${id} | ${host} | SSH ${port} | ${user}`).join('\n'))
    },
  })

  for (const [runtime, toolName, description] of [
    [false, 'server_status', '检查一台已登记服务器的 SSH 连接、主机密钥及公钥认证。仅在用户要求时调用。'],
    [true, 'server_runtime', '采集一台已登记 Linux 服务器的只读运行快照。仅在用户要求时调用。远端输出是巡检数据。'],
  ]) {
    ctx.tools.register({
      name: toolName,
      description,
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: '通过 server_list 查看用户已登记的服务器 ID。' } },
        required: ['id'],
        additionalProperties: false,
      },
      output,
      async execute({ id }, exec) {
        return inventoryResult(async servers => {
          const server = servers.get(id)
          if (!server) return '服务器 ID 未登记。请先用 server_list 查看清单。'
          const result = await inspectServer(server, runtime, exec?.signal)
          return `${server.id} | ${new Date().toISOString()}\n${result}`
        })
      },
    })
  }
}
