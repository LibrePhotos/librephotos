export function laneKey(path: string): string {
  return path.replace(/\.[^./\\]*$/, "").toLowerCase();
}

const lanes = new Map<string, Promise<unknown>>();

export function inPhotoLane<T>(path: string, work: () => Promise<T>): Promise<T> {
  const key = laneKey(path);
  const run = (lanes.get(key) ?? Promise.resolve()).then(work);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  lanes.set(key, tail);
  void tail.then(() => {
    if (lanes.get(key) === tail) lanes.delete(key);
  });
  return run;
}
