export enum CarDirection {
  Stop = 0,
  Front = 1,
  After = 2,
  Left = 3,
  Right = 4,
  LeftRotate = 5,
  RightRotate = 6,
  Brake = 7,
}

export const CarDirectionLabels: Record<CarDirection, string> = {
  [CarDirection.Stop]: '停',
  [CarDirection.Front]: '前',
  [CarDirection.After]: '后',
  [CarDirection.Left]: '左',
  [CarDirection.Right]: '右',
  [CarDirection.LeftRotate]: '左转',
  [CarDirection.RightRotate]: '右转',
  [CarDirection.Brake]: '停',
};
