import { WebSocketServer, WebSocket } from 'ws';
import net from 'net';

const WS_PORT = 8888;
const TCP_CONNECT_TIMEOUT_MS = 5000;

const wss = new WebSocketServer({ host: '0.0.0.0', port: WS_PORT });
console.log(`[bridge] WebSocket 桥接已启动 ws://0.0.0.0:${WS_PORT}`);

function connectCarTcp(host, port) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`连接小车 TCP 超时 (${host}:${port})，请确认小车已启动 app.py`));
    }, TCP_CONNECT_TIMEOUT_MS);

    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });

    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

wss.on('connection', (ws) => {
  let tcpSocket = null;

  ws.on('message', async (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      ws.send(JSON.stringify({ type: 'error', message: '无效 JSON' }));
      return;
    }

    if (msg.type === 'connect') {
      if (tcpSocket) {
        tcpSocket.destroy();
        tcpSocket = null;
      }

      try {
        tcpSocket = await connectCarTcp(msg.address, msg.port);
        console.log(`[bridge] TCP 已连接 ${msg.address}:${msg.port}`);
        ws.send(JSON.stringify({ type: 'connected' }));

        tcpSocket.on('data', (data) => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'data', data: data.toString() }));
          }
        });

        tcpSocket.on('error', (err) => {
          console.error('[bridge] TCP 错误:', err.message);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: err.message }));
          }
        });

        tcpSocket.on('close', () => {
          console.log('[bridge] TCP 已断开');
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'error', message: 'TCP 连接已断开' }));
          }
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        console.error('[bridge] TCP 连接失败:', message);
        ws.send(JSON.stringify({ type: 'error', message }));
      }
    } else if (msg.type === 'send') {
      if (tcpSocket && !tcpSocket.destroyed) {
        tcpSocket.write(msg.data);
        console.log('[bridge] →', msg.data);
      } else {
        ws.send(JSON.stringify({ type: 'error', message: 'TCP 未连接' }));
      }
    }
  });

  ws.on('close', () => {
    if (tcpSocket) tcpSocket.destroy();
  });
});
