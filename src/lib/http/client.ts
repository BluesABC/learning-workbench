// Only safe reads are retried. Writes and AI streams retain their single-request behavior.
export async function requestWithReadRetry(input: string, init?: RequestInit): Promise<Response> {
  if (init?.method && init.method.toUpperCase() !== 'GET') return fetch(input, init);
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const signal = init?.signal
        ? AbortSignal.any([init.signal, AbortSignal.timeout(10000)])
        : AbortSignal.timeout(10000);
      const response = await fetch(input, { ...init, signal });
      if (![502, 503, 504].includes(response.status)) return response;
      if (attempt === 2) throw new Error('服务暂时繁忙，请稍后刷新重试');
      await response.body?.cancel();
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      if (attempt === 2) throw new Error('暂时无法连接，请检查网络后刷新重试');
    }
    await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)));
  }
  throw new Error('暂时无法连接，请刷新重试');
}
