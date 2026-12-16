import type { LocalMapPoint } from "@librephotos/local-db";
import { describe, expect, it } from "vitest";
import { clusterFeed, type ShownClusters } from "./clusterFeed";
import { clusterPoints, type Cluster } from "./clusters";

const set = (n: number): LocalMapPoint[] => Array.from({ length: n }, (_, i): LocalMapPoint => [i, i, 1]);
const settle = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function heldBuilds() {
  const jobs: { points: readonly LocalMapPoint[]; stopped(): boolean; finish(): void }[] = [];
  const build = (points: readonly LocalMapPoint[], zoom: number, stopped: () => boolean) =>
    new Promise<readonly Cluster[] | null>(resolve => {
      jobs.push({ points, stopped, finish: () => resolve(stopped() ? null : clusterPoints(points, zoom)) });
    });
  return { jobs, build };
}

describe("clusterFeed", () => {
  it("finishes and shows the build under way when the points change, then builds only the newest", async () => {
    const { jobs, build } = heldBuilds();
    const shown: ShownClusters[] = [];
    const feed = clusterFeed(s => shown.push(s), build);
    const [a, b, c] = [set(3), set(4), set(5)];
    feed.want(a, 2);
    feed.want(b, 2);
    feed.want(c, 2);
    expect(jobs.map(j => j.points)).toEqual([a]);
    jobs[0]?.finish();
    await settle();
    expect(shown.map(s => s.points)).toEqual([a]);
    expect(jobs.map(j => j.points)).toEqual([a, c]);
    jobs[1]?.finish();
    await settle();
    expect(shown.map(s => s.points)).toEqual([a, c]);
    feed.want(b, 2);
    expect(jobs).toHaveLength(3);
  });

  it("stops a build when the same points are already clustered at the zoom now shown", () => {
    const { jobs, build } = heldBuilds();
    const points = set(6);
    const feed = clusterFeed(() => undefined, build);
    feed.want(points, 2);
    feed.want(points, 9);
    expect(jobs[0]?.stopped()).toBe(false);
    clusterPoints(points, 9);
    expect(jobs[0]?.stopped()).toBe(true);
  });

  it("shows nothing once stopped", async () => {
    const { jobs, build } = heldBuilds();
    const shown: ShownClusters[] = [];
    const feed = clusterFeed(s => shown.push(s), build);
    feed.want(set(3), 2);
    feed.stop();
    jobs[0]?.finish();
    await settle();
    expect(shown).toEqual([]);
  });
});
