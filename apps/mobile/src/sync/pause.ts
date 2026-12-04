export type AppActivity = {
  isActive: () => boolean;
  onChange: (listener: () => void) => void;
};

export function createPause(app: AppActivity): (ms: number) => Promise<void> {
  const waiting = new Set<() => void>();
  app.onChange(() => {
    if (!app.isActive()) for (const resume of [...waiting]) resume();
  });
  return (ms) => {
    if (!app.isActive()) return Promise.resolve();
    return new Promise((resolve) => {
      const resume = () => {
        clearTimeout(timer);
        waiting.delete(resume);
        resolve();
      };
      const timer = setTimeout(resume, ms);
      waiting.add(resume);
    });
  };
}
