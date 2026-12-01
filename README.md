# DeepSeek Harness 服务器管理

在 Harness 对话中查看自行登记的服务器，检查 SSH 连接、公钥认证，并采集 Linux 运行快照。清单存在运行 Harness 的机器上，修改后下次查询即生效。

## 安装

首版面向 DeepSeek Harness `0.2.2-rc.5` 及同一 `0.2.2` 发行线的后续版本。CLI 环境需要 Node.js `24.9` 或更新版本、pnpm 和 OpenSSH。Windows 使用系统自带的 OpenSSH 客户端，macOS 和 Linux 从 `PATH` 查找 `ssh`。远端运行快照支持 Linux。

**Harness Desktop**：打开侧栏「插件」→「添加插件」，粘贴 `github:DPH-1121/dsh-server-management#v0.1.0`。安装后重新启动 Harness。

**Harness Web CLI**：

```sh
dsh plugin --profile web add github:DPH-1121/dsh-server-management#v0.1.0
```

如果使用其他 CLI profile，把 `web` 换成正在使用的 profile，安装后重启它。也可以从 [GitHub Release](https://github.com/DPH-1121/dsh-server-management/releases/tag/v0.1.0) 下载 `dsh-server-management-0.1.0.tgz`，把文件的绝对路径粘贴到桌面端「添加插件」，或在 CLI 中作为 `dsh plugin --profile web add` 的参数。

## 登记服务器

在运行 Harness 的机器上创建 `~/.dsh/server-management/servers.json`（Windows 默认 `%USERPROFILE%\.dsh\server-management\servers.json`）。如果设置了 `DSH_HOME`，使用其下的 `server-management/servers.json`。

```json
{
  "servers": [
    { "id": "lab", "host": "192.0.2.10", "user": "ops" },
    { "id": "edge", "host": "edge.example.com", "port": 2222, "user": "monitor", "identityFile": "~/.ssh/edge_ed25519" }
  ]
}
```

替换上面的示例地址和账号，再按同样格式加入其他服务器。`id` 设为唯一的短名称，可用小写字母、数字、下划线和连字符。`host` 支持 DNS 主机名、IPv4 或裸 IPv6。`port` 默认 `22`。`identityFile` 可省略，此时 OpenSSH 尝试默认密钥和 ssh-agent 中的密钥。需要指定时填写绝对路径或 `~/` 开头的路径。只填写路径，密钥保留在本机。JSON 中的 Windows 路径可使用正斜杠，如 `C:/Users/me/.ssh/edge_ed25519`。

连接使用 OpenSSH 的非交互公钥认证和严格主机密钥验证。首次连接前，在可信渠道核对服务器指纹，再用同一操作系统账号通过 OpenSSH 将主机加入 `known_hosts`。例如手工连接上述示例中的 `edge` 时，先替换地址、账号及密钥路径，再执行：

```sh
ssh -F none -p 2222 -i ~/.ssh/edge_ed25519 monitor@edge.example.com
```

有口令的密钥可先加载到 `ssh-agent`。首版使用直连，适用于 Harness 主机可直接访问的服务器。SSH 别名配置、跳板机和密码登录留待后续版本。

## 在对话中使用

| 说法 | 工具 | 返回 |
| --- | --- | --- |
| 列出我登记的服务器 | `server_list` | ID、地址、SSH 端口、账号 |
| 检查 `lab` 的 SSH 连接 | `server_status` | 连接、主机密钥及公钥认证结果 |
| 查看 `lab` 的运行状态 | `server_runtime` | 主机名、系统、运行时间、负载、CPU、内存、磁盘、主要进程和失败的 systemd 服务 |

检查只针对清单中指定的服务器，远端执行固定的只读命令。查询结果会进入 Harness 对话，巡检账号应使用查看这些指标所需的最小权限。没有 systemd 或缺少某个系统命令时，该项标记为采集失败，其他指标仍会返回。

## 开发

插件直接运行 `src/` 中的 JavaScript。用 `node --check` 检查源码，用 `npm pack --dry-run` 查看打包清单，再将 tarball 装入隔离的 DSH profile 验证。`servers.example.json` 是公开样例。
