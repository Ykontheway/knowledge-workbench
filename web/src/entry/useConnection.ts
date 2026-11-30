import { useCallback, useEffect, useRef, useState } from "react";
import { checkConnection } from "./connection-client";
import type { ConnectionReport } from "./connection-types";

export function useConnection(preview: boolean) {
  const [report, setReport] = useState<ConnectionReport | null>(null);
  const [checking, setChecking] = useState(!preview);
  const current = useRef<AbortController | null>(null);
  const generation = useRef(0);

  const refresh = useCallback(async () => {
    if (preview) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const id = ++generation.current;
    setChecking(true);
    const timeout = setTimeout(() => controller.abort(), 10_000);
    try {
      const next = await checkConnection(controller.signal);
      if (generation.current === id) setReport(next);
    } catch {
      if (generation.current === id) setReport({
        state: "offline", backendVersion: null, serviceOrigin: null, checkedAt: new Date().toISOString(),
      });
    } finally {
      clearTimeout(timeout);
      if (generation.current === id) setChecking(false);
    }
  }, [preview]);

  useEffect(() => {
    void refresh();
    return () => { generation.current++; current.current?.abort(); };
  }, [refresh]);

  return { report, checking, refresh };
}
