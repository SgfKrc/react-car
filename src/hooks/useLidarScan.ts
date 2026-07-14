import { useEffect, useRef, useState } from 'react';
import * as ROSLIB from 'roslib';
import { getSharedRos, useRosbridge } from './useRosbridge';

const STALE_MS = 3000;
const SCAN_TYPES = [
  'sensor_msgs/msg/LaserScan',
  'sensor_msgs/LaserScan',
];

export type LidarScanState = 'idle' | 'active' | 'topic_only' | 'no_topic';

/** 通过 rosbridge 订阅 /scan，判断雷达是否在发布数据 */
export function useLidarScan(enabled: boolean) {
  const { connected, error } = useRosbridge(enabled);
  const [active, setActive] = useState(false);
  const [scanState, setScanState] = useState<LidarScanState>('idle');
  const lastMsgRef = useRef(0);
  const topicRef = useRef<ROSLIB.Topic | null>(null);
  const typeIndexRef = useRef(0);

  useEffect(() => {
    if (!enabled || !connected) {
      setActive(false);
      setScanState('idle');
      return;
    }

    const ros = getSharedRos();
    if (!ros) return;

    let cancelled = false;

    const subscribeScan = () => {
      if (cancelled) return;

      topicRef.current?.unsubscribe();
      const messageType = SCAN_TYPES[typeIndexRef.current] ?? SCAN_TYPES[0];

      const topic = new ROSLIB.Topic({
        ros,
        name: '/scan',
        messageType,
        queue_length: 1,
      });
      topicRef.current = topic;

      topic.subscribe(() => {
        lastMsgRef.current = Date.now();
        setActive(true);
        setScanState('active');
      });

      topic.getPublishers((publishers) => {
        if (cancelled || lastMsgRef.current > 0) return;
        setScanState(publishers.length > 0 ? 'topic_only' : 'no_topic');
      });
    };

    subscribeScan();

    const timer = window.setInterval(() => {
      const fresh = Date.now() - lastMsgRef.current < STALE_MS;
      const isActive = fresh && lastMsgRef.current > 0;
      setActive(isActive);
      if (isActive) {
        setScanState('active');
        return;
      }

      if (lastMsgRef.current === 0 && typeIndexRef.current < SCAN_TYPES.length - 1) {
        typeIndexRef.current += 1;
        subscribeScan();
        return;
      }

      topicRef.current?.getPublishers((publishers) => {
        if (cancelled || lastMsgRef.current > 0) return;
        setScanState(publishers.length > 0 ? 'topic_only' : 'no_topic');
      });
    }, 2000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      topicRef.current?.unsubscribe();
      topicRef.current = null;
      lastMsgRef.current = 0;
      typeIndexRef.current = 0;
      setActive(false);
      setScanState('idle');
    };
  }, [enabled, connected]);

  return { active, connected, error, scanState };
}
