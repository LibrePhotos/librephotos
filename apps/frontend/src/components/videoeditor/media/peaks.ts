export function peaksOf(channels: readonly Float32Array[], buckets: number): Float32Array {
  const peaks = new Float32Array(Math.max(0, buckets));
  const length = channels[0]?.length ?? 0;
  if (buckets <= 0 || length === 0) return peaks;
  for (let bucket = 0; bucket < buckets; bucket++) {
    const from = Math.floor((bucket * length) / buckets);
    const to = Math.max(from + 1, Math.floor(((bucket + 1) * length) / buckets));
    let peak = 0;
    for (const channel of channels) {
      for (let i = from; i < to && i < channel.length; i++) {
        const value = Math.abs(channel[i] ?? 0);
        if (value > peak) peak = value;
      }
    }
    peaks[bucket] = Math.min(1, peak);
  }
  return peaks;
}

export type DecodedAudio = Pick<AudioBuffer, "numberOfChannels" | "getChannelData">;

export function channelsOf(buffer: DecodedAudio): Float32Array[] {
  return Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel));
}

export function addPeaks(peaks: Float32Array, buffer: AudioBuffer, timestamp: number, from: number, to: number): void {
  const span = to - from;
  if (!(span > 0) || peaks.length === 0) return;
  const rate = buffer.sampleRate;
  const first = Math.max(0, Math.ceil((from - timestamp) * rate));
  const last = Math.min(buffer.length, Math.ceil((to - timestamp) * rate));
  for (const channel of channelsOf(buffer)) {
    for (let i = first; i < last; i++) {
      const bucket = Math.min(peaks.length - 1, Math.floor(((timestamp + i / rate - from) / span) * peaks.length));
      const value = Math.min(1, Math.abs(channel[i] ?? 0));
      if (value > (peaks[bucket] ?? 0)) peaks[bucket] = value;
    }
  }
}
