export function toggleStageVideo(root: ParentNode = document): void {
  const video = root.querySelector<HTMLVideoElement>("video.stage-video");
  if (!video) return;
  if (video.paused || video.ended) void video.play().catch(() => undefined);
  else video.pause();
}
