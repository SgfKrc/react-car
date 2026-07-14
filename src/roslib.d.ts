declare module 'roslib' {
  export class Ros {
    constructor(options: { url: string });
    on(event: 'connection' | 'error' | 'close', callback: () => void): void;
    close(): void;
  }

  export class Topic {
    constructor(options: { ros: Ros; name: string; messageType: string });
    subscribe(callback: (message: unknown) => void): void;
    unsubscribe(): void;
  }

  const ROSLIB: {
    Ros: typeof Ros;
    Topic: typeof Topic;
  };
  export default ROSLIB;
}
