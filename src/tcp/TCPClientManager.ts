export interface NetAddress {
  address: string;
  port: number;
}

type MessageHandler = (message: string) => void;
type ConnectionHandler = (connected: boolean) => void;
type ConnectResult = { ok: boolean; error?: string };

class TCPClientManager {
  private ws: WebSocket | null = null;
  private carAddress: NetAddress = { address: '192.168.43.169', port: 6000 };
  private bridgeUrl = 'ws://localhost:8888';
  private onMessage: MessageHandler = () => {};
  private connectionHandlers = new Set<ConnectionHandler>();
  private connected = false;

  onConnectionChange(handler: ConnectionHandler) {
    this.connectionHandlers.add(handler);
    return () => this.connectionHandlers.delete(handler);
  }

  private notifyConnection(connected: boolean) {
    this.connectionHandlers.forEach((h) => h(connected));
  }

  getCarAddress(): NetAddress {
    return { ...this.carAddress };
  }

  initNetAddress(netAddress: NetAddress) {
    if (netAddress.address) this.carAddress.address = netAddress.address;
    if (netAddress.port) this.carAddress.port = netAddress.port;
  }

  setBridgeUrl(url: string) {
    this.bridgeUrl = url;
  }

  setReceiveHandler(handler: MessageHandler) {
    this.onMessage = handler;
  }

  async connect(): Promise<ConnectResult> {
    this.disconnect();

    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: ConnectResult) => {
        if (settled) return;
        settled = true;
        resolve(result);
      };

      try {
        const ws = new WebSocket(this.bridgeUrl);
        this.ws = ws;

        const timeout = setTimeout(() => {
          ws.close();
          finish({
            ok: false,
            error: '连接超时：桥接已连通，但小车 TCP 无响应。请在小车执行 python3 app.py 启动 :6000 服务',
          });
        }, 8000);

        ws.onopen = () => {
          ws.send(
            JSON.stringify({
              type: 'connect',
              address: this.carAddress.address,
              port: this.carAddress.port,
            }),
          );
        };

        ws.onmessage = (event) => {
          try {
            const msg = JSON.parse(event.data as string);
            if (msg.type === 'connected') {
              clearTimeout(timeout);
              this.connected = true;
              this.notifyConnection(true);
              finish({ ok: true });
            } else if (msg.type === 'error') {
              clearTimeout(timeout);
              console.error('[TCPClient]', msg.message);
              this.connected = false;
              this.notifyConnection(false);
              finish({
                ok: false,
                error: `小车 TCP 连接失败 (${this.carAddress.address}:${this.carAddress.port}): ${msg.message}`,
              });
            } else if (msg.type === 'data') {
              this.onMessage(msg.data);
            }
          } catch {
            this.onMessage(event.data as string);
          }
        };

        ws.onerror = () => {
          clearTimeout(timeout);
          this.connected = false;
          this.notifyConnection(false);
          finish({ ok: false, error: `无法连接桥接服务 ${this.bridgeUrl}，请先运行 npm run bridge` });
        };

        ws.onclose = () => {
          this.connected = false;
          this.notifyConnection(false);
        };
      } catch {
        finish({ ok: false, error: 'WebSocket 初始化失败' });
      }
    });
  }

  isConnect(): boolean {
    return this.connected && this.ws?.readyState === WebSocket.OPEN;
  }

  async sendMessage(message: string): Promise<boolean> {
    if (this.isConnect() && this.ws) {
      this.ws.send(JSON.stringify({ type: 'send', data: message }));
      return true;
    }
    console.log('[TCPClient] 正在重连...');
    const result = await this.connect();
    if (result.ok && this.ws) {
      this.ws.send(JSON.stringify({ type: 'send', data: message }));
      return true;
    }
    return false;
  }

  disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
    this.notifyConnection(false);
  }
}

export const tcpClient = new TCPClientManager();
