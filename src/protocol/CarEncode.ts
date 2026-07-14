import { CarDirection } from './CarEnum';

const IS_DEBUG = import.meta.env.DEV;

function numberToHex(num: number, len: number): string {
  let hex = num.toString(16);
  while (hex.length < len) hex = '0' + hex;
  return hex.toUpperCase();
}

function getCheckChecksum(data: string): number {
  let calculatedChecksum = 0;
  for (let i = 0; i < data.length; i += 2) {
    const byte = parseInt(data.substring(i, i + 2), 16);
    calculatedChecksum = (calculatedChecksum + byte) % 256;
  }
  return calculatedChecksum;
}

function BaseEncode(type: string, ...datas: string[]): string {
  const info = datas.join('');
  const size = numberToHex(info.length + 2, 2);
  let code = '01' + type + size + info;
  code += numberToHex(getCheckChecksum(code), 2);
  code = `$${code}#`;
  if (IS_DEBUG) console.log('[CarEncode]', code);
  return code;
}

function formatSpeed(v: number): number {
  let n = Math.round(v);
  if (n < 0) n += 256;
  return n;
}

export namespace CarEncode {
  export function TrackingOpenEncode(): string {
    return BaseEncode('63');
  }

  export function TrackingCloseEncode(): string {
    return BaseEncode('64');
  }

  export function TakePhotosEncode(): string {
    return BaseEncode('60');
  }

  export function StartRecordingEncode(): string {
    return BaseEncode('61');
  }

  export function CloseRecordingEncode(): string {
    return BaseEncode('62');
  }

  export function CtrlCarEncode(speed_x: number, speed_y: number): string {
    const send_x = formatSpeed(speed_x);
    const send_y = formatSpeed(speed_y);
    return BaseEncode('10', numberToHex(send_x, 2) + numberToHex(send_y, 2));
  }

  export function ButtonCarEncode(d: CarDirection): string {
    return BaseEncode('15', numberToHex(d, 2));
  }

  export function UpSpeedCarEncode(l1: number, l2: number, r1: number, r2: number): string {
    return BaseEncode(
      '21',
      numberToHex(formatSpeed(l1), 2),
      numberToHex(formatSpeed(l2), 2),
      numberToHex(formatSpeed(r1), 2),
      numberToHex(formatSpeed(r2), 2),
    );
  }
}
