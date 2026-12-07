export interface ApiEnvelope<T> {
  data: T;
  error: { code: string; message: string } | null;
  meta: { page?: number; total?: number; pageSize?: number } | null;
}

export async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData) ? { "content-type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
  });

  const payload = (await response.json().catch(() => null)) as ApiEnvelope<T> | null;
  if (!response.ok || !payload || payload.error) {
    throw new Error(payload?.error?.message ?? `请求失败 (${response.status})`);
  }
  return payload.data;
}

export function jsonBody(value: unknown): RequestInit {
  return { headers: { "content-type": "application/json" }, body: JSON.stringify(value) };
}
