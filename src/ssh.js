import { spawn } from 'node:child_process'
import { join } from 'node:path'

const snapshot = `export LC_ALL=C
section() {
    printf '\\n[%s]\\n' "$1"
    shift
    "$@" 2>&1 || printf '[该项采集失败]\\n'
}
cpu_usage() {
    top -bn2 -d 0.3 | awk '/^%Cpu/ { line = $0 } END { if (line == "") exit 1; print line }'
}
section hostname hostname
section os grep '^PRETTY_NAME=' /etc/os-release
section uptime_and_load uptime
section logical_cpus getconf _NPROCESSORS_ONLN
section cpu_usage cpu_usage
section memory free -h
section disk df -hP -l -x tmpfs -x devtmpfs
section top_processes sh -c 'ps -eo pid,comm,pcpu,pmem --sort=-pcpu | head -n 9'
section failed_services systemctl --failed --type=service --no-legend --plain --no-pager
`

export function sshArguments(server, runtime) {
  const args = [
    '-F', 'none', '-T', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=5',
    '-o', 'StrictHostKeyChecking=yes', '-o', 'UpdateHostKeys=no',
    '-o', 'ClearAllForwardings=yes', '-o', 'ForwardAgent=no',
    '-o', 'PreferredAuthentications=publickey',
    '-p', String(server.port), '-l', server.user,
  ]
  if (server.identityFile) args.push('-o', 'IdentitiesOnly=yes', '-i', server.identityFile)
  return [...args, '--', server.host, ...(runtime ? ['sh', '-s'] : ['true'])]
}

function capture(stream, limit) {
  const chunks = []
  let bytes = 0
  let truncated = false
  stream.on('data', chunk => {
    const captured = chunk.subarray(0, limit - bytes)
    if (captured.length) chunks.push(captured)
    bytes += captured.length
    if (captured.length !== chunk.length) truncated = true
  })
  return () => {
    const content = Buffer.concat(chunks, bytes).toString('utf8')
    const text = content.replace(/[\u0000-\u0008\u000b-\u000c\u000e-\u001f\u007f-\u009f]/gu, '').trim()
    return truncated ? `${text}\n[输出已截断]` : text
  }
}

function sshFailure(code, stderr) {
  if (/REMOTE HOST IDENTIFICATION HAS CHANGED/i.test(stderr)) return '主机密钥与 known_hosts 记录不匹配。'
  if (/host key verification failed|no .*host key is known/i.test(stderr)) return '主机密钥未通过验证，请核对本机 known_hosts。'
  if (/permission denied|no supported authentication methods/i.test(stderr)) return 'SSH 公钥认证失败，请检查账号、私钥或 ssh-agent。'
  if (/could not resolve hostname|name or service not known/i.test(stderr)) return '主机名解析失败。'
  if (/connection refused/i.test(stderr)) return 'SSH 端口拒绝连接。'
  if (/timed? ?out|no route to host|network is unreachable/i.test(stderr)) return 'SSH 网络不可达或连接超时。'
  if (code === 255) return 'SSH 连接失败，请从 Harness 所在机器用 OpenSSH 复查。'
  return `远程检查返回退出码 ${code ?? '未知'}。`
}

export async function inspectServer(server, runtime, signal) {
  signal?.throwIfAborted()
  const deadline = AbortSignal.timeout(runtime ? 20_000 : 12_000)
  const ssh = process.platform === 'win32'
    ? join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe')
    : 'ssh'
  const child = spawn(ssh, sshArguments(server, runtime), {
    env: { ...process.env, LC_ALL: 'C' },
    windowsHide: true,
    signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
    killSignal: 'SIGKILL',
  })
  const stdout = capture(child.stdout, 24 * 1024)
  const stderr = capture(child.stderr, 8 * 1024)
  let spawnError
  child.on('error', error => { spawnError = error })
  child.stdin.on('error', () => {})
  child.stdin.end(runtime ? snapshot : undefined)
  const code = await new Promise(resolve => child.once('close', resolve))
  signal?.throwIfAborted()

  if (deadline.aborted) return 'SSH 检查超时。'
  if (spawnError?.code === 'ENOENT') return '找不到系统 OpenSSH 客户端。'
  if (spawnError) return '无法启动系统 OpenSSH 客户端。'
  if (code !== 0) return sshFailure(code, stderr())
  if (!runtime) return 'SSH 已连接，主机密钥验证及公钥认证成功。'
  return stdout() || 'SSH 已连接，但服务器未返回运行快照。'
}
