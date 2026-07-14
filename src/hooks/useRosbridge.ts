import { useEffect, useState } from 'react';
import * as ROSLIB from 'roslib';
import { netPreferences } from '../utils/preferences';

type Listener = () => void;

let sharedRos: ROSLIB.Ros | null = null;
let sharedUrl = '';
let sharedConnected = false;
let sharedError = '';
const listeners = new Set<Listener>();

function notify() {
  listeners.forEach((fn) => fn());
}

function ensureRos(url: string): ROSLIB.Ros {
  if (sharedRos && sharedUrl === url) return sharedRos;

  if (sharedRos) {
    sharedRos.close();
    sharedRos = null;
  }

  sharedUrl = url;
  sharedConnected = false;
  sharedError = '';

  const ros = new ROSLIB.Ros({ url });
  sharedRos = ros;

  ros.on('connection', () => {
    sharedConnected = true;
    sharedError = '';
    notify();
  });

  ros.on('error', () => {
    sharedConnected = false;
    sharedError = 'rosbridge 连接失败，请在小车执行 scripts/start-rosbridge.sh';
    notify();
  });

  ros.on('close', () => {
    sharedConnected = false;
    notify();
  });

  return ros;
}

export function getSharedRos(): ROSLIB.Ros | null {
  return sharedRos;
}

/** 全局复用一条 rosbridge 连接，避免多组件重复建连 */
export function useRosbridge(enabled: boolean) {
  const [connected, setConnected] = useState(sharedConnected);
  const [error, setError] = useState(sharedError);

  useEffect(() => {
    if (!enabled) return;

    const cfg = netPreferences.get();
    ensureRos(`ws://${cfg.ip}:9090`);

    const sync = () => {
      setConnected(sharedConnected);
      setError(sharedError);
    };

    listeners.add(sync);
    sync();

    return () => {
      listeners.delete(sync);
    };
  }, [enabled]);

  return { connected, error };
}
