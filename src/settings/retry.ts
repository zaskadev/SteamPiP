/** After a start there may be no network yet: how long to wait for each new try. */
export const RETRIES = [30_000, 120_000, 600_000];

/** Asks now and, while nobody answers, a few times more. Returns the stop. */
export function untilAnswered(ask: () => Promise<boolean>): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const attempt = async (tries: number) => {
    if (await ask() || stopped || tries >= RETRIES.length) return;
    timer = setTimeout(() => void attempt(tries + 1), RETRIES[tries]);
  };
  void attempt(0);
  return () => { stopped = true; clearTimeout(timer); };
}
