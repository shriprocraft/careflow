"use client";
import { useCallback, useEffect, useState } from "react";

export class RequestError extends Error {
  constructor(
    message: string,
    public code: number,
  ) {
    super(message);
  }
}
let demo = false;
export function enableDemo() {
  demo = true;
}
export async function api<T = unknown>(
  path: string,
  method = "GET",
  body?: object,
  signal?: AbortSignal,
): Promise<T> {
  if (demo) {
    const { demoApi } = await import("./demo-api");
    try {
      return (await demoApi(path, method, body || {})) as T;
    } catch (error) {
      if (error instanceof RequestError && error.code === 401 && !path.startsWith("auth/"))
        window.location.replace("/");
      throw error;
    }
  }
  const response = await fetch("/api/" + path, {
    method,
    signal,
    credentials: "same-origin",
    cache: "no-store",
    headers: { "Content-Type": "application/json", "X-Careflow": "1" },
    body: method === "GET" ? undefined : JSON.stringify(body || {}),
  });
  const data = await response.json().catch(() => null);
  if (response.status === 401 && !path.startsWith("auth/")) window.location.replace("/");
  if (!response.ok || data === null)
    throw new RequestError(data?.error || "Could not complete the request. Please retry.", response.status);
  return data;
}
async function loadPages<T>(path: string, signal: AbortSignal, all: boolean) {
  const first = await api<T>(path, "GET", undefined, signal);
  if (!all) return first;
  const result = first as { items: unknown[]; total: number };
  const size = result.items.length;
  if (size === 0) return first;
  for (let page = 2; page <= Math.ceil(result.total / size); page++) {
    const batch = await api<{ items: unknown[] }>(path + "&page=" + page, "GET", undefined, signal);
    result.items.push(...batch.items);
  }
  return first;
}
export function useData<T>(path: string | null, refresh = 0, all = false) {
  const [state, set] = useState<{ path: string; data?: T; error?: string }>({ path: "" });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (!path) return;
    const abort = new AbortController();
    loadPages<T>(path, abort.signal, all)
      .then((data) => {
        if (!abort.signal.aborted) set({ path, data });
      })
      .catch((e) => {
        if (!abort.signal.aborted) set({ path, error: e.message });
      });
    return () => abort.abort();
  }, [path, refresh, attempt, all]);
  return {
    data: state.path === path ? state.data : undefined,
    error: state.path === path ? state.error : undefined,
    retry: () => retry((n) => n + 1),
  };
}
export function useDebounce(value: string) {
  const [v, set] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => set(value), 240);
    return () => clearTimeout(timer);
  }, [value]);
  return v;
}
export function useRefresh() {
  const [version, bump] = useState(0);
  const invalidate = useCallback(() => bump((x) => x + 1), []);
  const [connected, change] = useState(false);
  useEffect(() => {
    if (demo) {
      window.addEventListener("focus", invalidate);
      return () => window.removeEventListener("focus", invalidate);
    }
    let done = false,
      ws: WebSocket,
      delay = 800,
      timer: ReturnType<typeof setTimeout>,
      coalesce: ReturnType<typeof setTimeout>;
    function connect() {
      ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/live");
      ws.onmessage = () => {
        delay = 800;
        change(true);
        clearTimeout(coalesce);
        coalesce = setTimeout(invalidate, 70);
      };
      ws.onclose = (e) => {
        if (done) return;
        if (e.code === 4001) {
          location.replace("/");
          return;
        }
        change(false);
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 20000);
      };
    }
    connect();
    window.addEventListener("focus", invalidate);
    return () => {
      done = true;
      clearTimeout(timer);
      clearTimeout(coalesce);
      ws.close();
      window.removeEventListener("focus", invalidate);
    };
  }, [invalidate]);
  useEffect(() => {
    const poll = setInterval(invalidate, connected ? 60000 : 8000);
    return () => clearInterval(poll);
  }, [connected, invalidate]);
  return { version, invalidate };
}
