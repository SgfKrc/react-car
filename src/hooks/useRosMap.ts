import { useEffect, useRef, useState } from 'react';
import * as ROSLIB from 'roslib';
import { type OccupancyGridData, parseOccupancyGrid } from '../utils/mapRenderer';
import { getSharedRos, useRosbridge } from './useRosbridge';

const MAP_TYPES = [
  'nav_msgs/msg/OccupancyGrid',
  'nav_msgs/OccupancyGrid',
];

export function useRosMap(enabled: boolean) {
  const { connected, error } = useRosbridge(enabled);
  const [mapData, setMapData] = useState<OccupancyGridData | null>(null);
  const topicRef = useRef<ROSLIB.Topic | null>(null);
  const typeIndexRef = useRef(0);
  const gotDataRef = useRef(false);

  useEffect(() => {
    if (!enabled || !connected) {
      setMapData(null);
      gotDataRef.current = false;
      return;
    }

    const ros = getSharedRos();
    if (!ros) return;

    let cancelled = false;
    gotDataRef.current = false;
    typeIndexRef.current = 0;

    const subscribeMap = () => {
      if (cancelled) return;

      topicRef.current?.unsubscribe();
      const messageType = MAP_TYPES[typeIndexRef.current] ?? MAP_TYPES[0];

      const topic = new ROSLIB.Topic({
        ros,
        name: '/map',
        messageType,
      });
      topicRef.current = topic;

      topic.subscribe((msg) => {
        const parsed = parseOccupancyGrid(msg as Record<string, unknown>);
        if (parsed) {
          gotDataRef.current = true;
          setMapData(parsed);
        }
      });
    };

    subscribeMap();

    const retryTimer = window.setInterval(() => {
      if (gotDataRef.current || typeIndexRef.current >= MAP_TYPES.length - 1) return;
      typeIndexRef.current += 1;
      subscribeMap();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(retryTimer);
      topicRef.current?.unsubscribe();
      topicRef.current = null;
      setMapData(null);
      gotDataRef.current = false;
    };
  }, [enabled, connected]);

  return { mapData, connected, error };
}
