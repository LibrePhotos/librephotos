export function peakBuckets(seconds: number): number {
  if (!(seconds > 0) || !Number.isFinite(seconds)) return 0;
  return Math.min(4000, Math.max(16, Math.ceil(seconds * 24)));
}

export function resamplePeaks(peaks: Float32Array, from: number, to: number, columns: number): Float32Array {
  const result = new Float32Array(Math.max(0, columns));
  const length = peaks.length;
  if (length === 0 || columns <= 0 || !(to > from)) return result;
  const span = to - from;
  for (let column = 0; column < columns; column++) {
    const start = Math.floor(from * length + (column / columns) * span * length);
    const end = Math.max(start + 1, Math.floor(from * length + ((column + 1) / columns) * span * length));
    let peak = 0;
    for (let i = Math.max(0, start); i < end && i < length; i++) {
      const value = peaks[i] ?? 0;
      if (value > peak) peak = value;
    }
    result[column] = peak;
  }
  return result;
}
