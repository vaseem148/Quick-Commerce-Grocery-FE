/** What went wrong, in words for the person at the screen. */
export class Trouble extends Error {
  constructor(
    text: string,
    readonly status: number,
  ) {
    super(text);
  }
}

export async function ask<T>(path: string, body?: unknown): Promise<T> {
  let answer: Response;
  try {
    answer = await fetch(`/api${path}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Trouble('The server does not answer. Is it running?', 0);
  }
  if (answer.ok) return (await answer.json()) as T;
  const told = (await answer.json().catch(() => null)) as { text?: string } | null;
  throw new Trouble(told?.text ?? 'That did not work.', answer.status);
}
