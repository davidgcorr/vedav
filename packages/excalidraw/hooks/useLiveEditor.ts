import { useEffect, useRef, useState } from "react";

/** Debounced edits that keep focus, follow undo, and discard stale renders. */
export const useLiveEditor = <T>({
  value,
  keyOf,
  save,
  ownerWindow,
  enabled = true,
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
  const task = useRef<(() => Promise<void>) | null>(null);
  const timer = useRef<number | null>(null);
  const running = useRef<Promise<void> | null>(null);
  const flushedRevision = useRef<number | null>(null);
  const sourceKey = keyOf(value);
  const lastSource = useRef(sourceKey);
  const callbacks = useRef({ keyOf, save });
  callbacks.current = { keyOf, save };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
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
    if (!enabled) {
      return;
    }
    let key: string;
    try {
      key = callbacks.current.keyOf(draft);
    } catch {
      key = "invalid";
    }
    if (key === sourceKey) {
      setPending(false);
      setError("");
      return;
    }
    const currentRevision = revision.current;
    const isCurrent = () =>
      (mounted.current || flushedRevision.current === currentRevision) &&
      revision.current === currentRevision;
    setPending(true);
    const execute = () => {
      task.current = null;
      const work = (async () => {
        try {
          expected.current = key;
          await callbacks.current.save(draft, isCurrent);
          if (mounted.current && isCurrent()) {
            setError("");
          }
        } catch (error) {
          if (mounted.current && isCurrent()) {
            setError((error as Error).message);
          }
        } finally {
          if (mounted.current && isCurrent()) {
            setPending(false);
          }
          if (flushedRevision.current === currentRevision) {
            flushedRevision.current = null;
          }
        }
      })();
      running.current = work;
      return work.finally(() => {
        if (running.current === work) {
          running.current = null;
        }
      });
    };
    task.current = execute;
    timer.current = ownerWindow.setTimeout(execute, 250);
    return () => {
      if (timer.current !== null) {
        ownerWindow.clearTimeout(timer.current);
      }
      if (task.current === execute) {
        task.current = null;
      }
    };
  }, [draft, enabled, ownerWindow, sourceKey]);

  return {
    draft,
    error,
    pending,
    flush: async () => {
      flushedRevision.current = revision.current;
      if (timer.current !== null) {
        ownerWindow.clearTimeout(timer.current);
      }
      while (task.current || running.current) {
        if (task.current) {
          await task.current();
        } else if (running.current) {
          await running.current;
        }
      }
    },
    setDraft: (next: T) => {
      revision.current++;
      setDraft(next);
    },
  };
};
