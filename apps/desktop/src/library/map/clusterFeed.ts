import type { LocalMapPoint } from "@librephotos/local-db";
import { builtClusters, clusterPointsInSlices, type Cluster } from "./clusters";

export type ShownClusters = { points: readonly LocalMapPoint[]; clusters: readonly Cluster[] };

export type ClusterFeed = { want(points: readonly LocalMapPoint[], zoom: number): void; stop(): void };

type Job = { points: readonly LocalMapPoint[]; zoom: number };

export function clusterFeed(show: (shown: ShownClusters) => void, build = clusterPointsInSlices): ClusterFeed {
  let newest: Job | null = null;
  let running = false;
  let stopped = false;

  const needless = (job: Job) =>
    stopped || (newest !== null && newest !== job && newest.points === job.points && builtClusters(newest.points, newest.zoom) !== null);

  const run = async () => {
    running = true;
    let job = newest;
    while (job !== null && !stopped) {
      const current = job;
      const clusters = await build(current.points, current.zoom, () => needless(current));
      if (clusters !== null && !stopped) show({ points: current.points, clusters });
      job = newest === current ? null : newest;
    }
    running = false;
  };

  return {
    want(points, zoom) {
      newest = { points, zoom };
      if (!running) void run();
    },
    stop() {
      stopped = true;
    },
  };
}
