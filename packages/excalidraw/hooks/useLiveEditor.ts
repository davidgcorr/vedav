import { useEffect, useRef, useState } from "react";

/** Debounced edits that keep focus, follow undo, and discard stale renders. */
export const useLiveEditor = <T,>({
  value, keyOf, save, ownerWindow, enabled = true,
}: {
  value: T;
  keyOf: (value: T) => string;
  save: (value: T, isCurrent: () => boolean) => void | Promise<void>;
  ownerWindow: Window;
  enabled?: boolean;
}) => {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const revision = useRef(0);
  const mounted = useRef(true);
  const expected = useRef<string | null>(null);
  const sourceKey = keyOf(value);
  const lastSource = useRef(sourceKey);
  const callbacks = useRef({ keyOf, save });
  callbacks.current = { keyOf, save };

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; revision.current++; };
  }, []);

  useEffect(() => {
    if (sourceKey !== lastSource.current) {
      lastSource.current = sourceKey;
      if (sourceKey !== expected.current) {
        revision.current++;
        setDraft(value);
        setError("");
        setPending(false);
      }
      expected.current = null;
    }
  }, [sourceKey, value]);

  useEffect(() => {
    if (!enabled) { return; }
    let key: string;
    try { key = callbacks.current.keyOf(draft); }
    catch { key = "invalid"; }
    if (key === sourceKey) { setPending(false); setError(""); return; }
    const currentRevision = revision.current;
    const isCurrent = () => mounted.current && revision.current === currentRevision;
    setPending(true);
    const timer = ownerWindow.setTimeout(async () => {
      try {
        expected.current = key;
        await callbacks.current.save(draft, isCurrent);
        if (isCurrent()) { setError(""); }
      } catch (error) {
        if (isCurrent()) { setError((error as Error).message); }
      } finally {
        if (isCurrent()) { setPending(false); }
      }
    }, 250);
    return () => ownerWindow.clearTimeout(timer);
  }, [draft, enabled, ownerWindow, sourceKey]);

  return {
    draft, error, pending,
    setDraft: (next: T) => { revision.current++; setDraft(next); },
  };
};
