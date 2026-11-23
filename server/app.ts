import 'dotenv/config';
import { createServer } from 'node:http';
import type { Socket } from 'node:net';
import next from 'next';
import { WebSocket, WebSocketServer } from 'ws';
import { auth } from '../src/lib/auth/runtime';
import { db } from '../src/lib/db/runtime';
import { storeChat } from '../src/features/chat/service';
const args = process.argv.slice(2);
function arg(name: string, fallback: string) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}
const port = Number(arg('--port', process.env.PORT || '3000'));
const hostname = arg('--hostname', '0.0.0.0');
const dev = args.includes('--dev');
const app = next({ dev, hostname, port });
await app.prepare();
const handle = app.getRequestHandler();
const upgrade = app.getUpgradeHandler();
const server = createServer((req, res) => {
  void handle(req, res);
});
const wss = new WebSocketServer({ noServer: true, maxPayload: 16384 });
type Connection = { ws: WebSocket; userId: string; cookie: string; alive: boolean };
const connections = new Set<Connection>();
function send(ws: WebSocket, value: unknown) {
  if (ws.readyState !== WebSocket.OPEN) return;
  if (ws.bufferedAmount > 1024 * 1024) {
    ws.close(1013, '连接拥堵，请重新连接');
    return;
  }
  ws.send(JSON.stringify(value));
}
function broadcast(value: unknown) {
  for (const c of connections) send(c.ws, value);
}
function presence() {
  broadcast({ type: 'presence', online: new Set([...connections].map((c) => c.userId)).size });
}
async function session(cookie: string) {
  return auth.api.getSession({ headers: new Headers({ cookie }) });
}
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/ws') {
    if (dev && req.url?.startsWith('/_next/')) {
      void upgrade(req, socket, head);
    } else socket.destroy();
    return;
  }
  const expected = process.env.BETTER_AUTH_URL ? new URL(process.env.BETTER_AUTH_URL).origin : '';
  if (!expected || req.headers.origin !== expected) {
    socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
    socket.destroy();
    return;
  }
  const cookie = req.headers.cookie || '';
  (socket as Socket).setTimeout(10000, () => socket.destroy());
  session(cookie)
    .then((s) => {
      if (!s) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }
      (socket as Socket).setTimeout(0);
      wss.handleUpgrade(req, socket, head, (ws) => {
        const c: Connection = { ws, userId: s.user.id, cookie, alive: true };
        connections.add(c);
        send(ws, { type: 'ready', user: { id: s.user.id, name: s.user.name } });
        presence();
        ws.on('pong', () => {
          c.alive = true;
        });
        ws.on('message', (raw) => {
          void (async () => {
            let value: unknown;
            try {
              value = JSON.parse(raw.toString());
            } catch {
              send(ws, { type: 'error', error: '消息格式不正确' });
              return;
            }
            try {
              const active = await session(cookie);
              if (!active || active.user.id !== c.userId) {
                ws.close(1008, '登录已失效');
                return;
              }
              const result = await storeChat(c.userId, value);
              if (result.duplicate) send(ws, { type: 'message', message: result.message });
              else broadcast({ type: 'message', message: result.message });
            } catch (e) {
              const code = e instanceof Error ? e.message : '';
              send(ws, {
                type: 'error',
                clientId: (value as { clientId?: string })?.clientId,
                error:
                  code === 'RATE_LIMIT'
                    ? '发送较频繁，请稍后重试'
                    : code === 'REPLY_NOT_FOUND'
                      ? '引用的消息已不存在'
                      : '消息发送失败，请检查内容后重试',
              });
            }
          })();
        });
        ws.on('close', () => {
          connections.delete(c);
          presence();
        });
        ws.on('error', () => {});
      });
    })
    .catch(() => socket.destroy());
});
const heartbeat = setInterval(() => {
  for (const c of connections) {
    if (!c.alive) {
      c.ws.terminate();
      continue;
    }
    c.alive = false;
    c.ws.ping();
    void session(c.cookie)
      .then((s) => {
        if (!s) c.ws.close(1008, '登录已失效');
      })
      .catch(() => c.ws.close(1011, '会话验证失败'));
  }
}, 30000);
heartbeat.unref();
let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  clearInterval(heartbeat);
  for (const c of connections) c.ws.close(1001, '服务正在重启');
  setTimeout(() => {
    for (const c of connections) c.ws.terminate();
  }, 1000).unref();
  server.close();
  await app.close();
  await db.$disconnect();
  process.exit(0);
}
process.on('SIGTERM', () => void stop());
process.on('SIGINT', () => void stop());
server.listen(port, hostname, () =>
  console.log(`Learning Workbench listening on ${hostname}:${port}`),
);
