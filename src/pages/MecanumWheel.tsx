import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CarRockerComponents } from '../components/CarRockerComponents';
import { carApi } from '../tcp/CarApi';
import { CarEncode } from '../protocol/CarEncode';
import { useTcpConnection } from '../hooks/useTcpConnection';
import './MecanumWheel.css';

function SliderRow({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="slider-row">
      <span className="slider-label">{label}</span>
      <input
        type="range"
        min={-100}
        max={100}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="slider-value">{value.toFixed(0)}</span>
    </div>
  );
}

export function MecanumWheel() {
  const navigate = useNavigate();
  const { connected } = useTcpConnection(false);
  const [l1, setL1] = useState(0);
  const [l2, setL2] = useState(0);
  const [r1, setR1] = useState(0);
  const [r2, setR2] = useState(0);

  const sendSpeed = () => {
    carApi.send(CarEncode.UpSpeedCarEncode(l1, l2, r1, r2));
  };

  const resetAll = () => {
    setL1(0);
    setL2(0);
    setR1(0);
    setR2(0);
    carApi.send(CarEncode.UpSpeedCarEncode(0, 0, 0, 0));
  };

  return (
    <div className="page mecanum-page">
      <header className="mecanum-header">
        <button type="button" className="btn btn-back" onClick={() => navigate('/index')}>
          ← 返回
        </button>
        <h2>麦克纳姆轮</h2>
      </header>

      {!connected && (
        <div className="mecanum-warn">
          ⚠ 未连接小车，发送的控制指令不会生效。
          <button type="button" className="btn btn-link" onClick={() => navigate('/')}>
            前去连接
          </button>
        </div>
      )}

      <div className="mecanum-body">
        <div className="mecanum-col">
          <div className="sliders-block">
            <SliderRow label="左前" value={l1} onChange={setL1} />
            <SliderRow label="左后" value={l2} onChange={setL2} />
          </div>
          <div className="rocker-block">
            <CarRockerComponents size={150} />
          </div>
        </div>

        <div className="mecanum-col">
          <div className="sliders-block">
            <SliderRow label="右前" value={r1} onChange={setR1} />
            <SliderRow label="右后" value={r2} onChange={setR2} />
          </div>
          <div className="actions-block">
            <button type="button" className="btn" onClick={sendSpeed}>
              更新速度
            </button>
            <button type="button" className="btn" onClick={resetAll}>
              全部归零
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
