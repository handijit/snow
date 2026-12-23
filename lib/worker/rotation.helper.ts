/** A 3 × 3 rotation matrix, row by row. */
type Matrix = readonly number[];

const IDENTITY: Matrix = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Turns a matrix by a rotation vector (axis × angle) and keeps its rows at unit length. */
const rotate = (matrix: Matrix, [ax, ay, az]: readonly number[]): Matrix => {
  const angle = Math.hypot(ax, ay, az);
  if (angle < 1e-5) return matrix;
  const x = ax / angle;
  const y = ay / angle;
  const z = az / angle;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const k = 1 - c;
  const turn = [
    c + x * x * k,
    x * y * k - z * s,
    x * z * k + y * s,
    y * x * k + z * s,
    c + y * y * k,
    y * z * k - x * s,
    z * x * k - y * s,
    z * y * k + x * s,
    c + z * z * k,
  ];
  return [0, 3, 6].flatMap((row) => {
    const cells = [0, 1, 2].map(
      (column) =>
        turn[row] * matrix[column] +
        turn[row + 1] * matrix[3 + column] +
        turn[row + 2] * matrix[6 + column]
    );
    // Rounding would slowly stretch the ball over thousands of frames.
    const length = Math.hypot(...cells);
    return cells.map((cell) => cell / length);
  });
};

export type { Matrix };
export { IDENTITY, rotate };
