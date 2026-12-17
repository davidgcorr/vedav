import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "@excalidraw/excalidraw/components/App";

import { runMcpCommand } from "./commands";

export const useMcpConnection = (drawingId: string | null) => {
  const app = useApp();
  const base = (
    import.meta.env.VITE_APP_MCP_WORKER_URL as string | undefined
  )?.replace(/\/$/, "");
  const [status, setStatus] = useState<
    "disconnected" | "connecting" | "connected"
  >("disconnected");
  const [credentials, setCredentials] = useState<{
    token: string;
    url: string;
  } | null>(null);
  const [error, setError] = useState("");
  const current = useRef<{
    socket?: WebSocket;
    token: string;
    revision: number;
    room: string;
  } | null>(null);
  const latestDrawing = useRef(drawingId);
  latestDrawing.current = drawingId;
  const roomHash = useCallback(
    () => app.ownerWindow.location.hash.match(/^#room=[^&]+/)?.[0] ?? "",
    [app],
  );
  const activeRoom = roomHash();
  const revision = useRef(0);
  const mounted = useRef(true);
  const disconnect = () => {
    revision.current++;
    const previous = current.current;
    current.current = null;
    previous?.socket?.close();
    if (previous && base) {
      void app.ownerWindow
        .fetch(`${base}/disconnect`, {
          method: "DELETE",
          headers: { Authorization: `Bearer ${previous.token}` },
          keepalive: true,
        })
        .catch(() => {});
    }
    if (mounted.current) {
      setStatus("disconnected");
      setCredentials(null);
    }
  };
  const cleanup = useRef(disconnect);
  cleanup.current = disconnect;
  useEffect(() => {
    mounted.current = true;
    const leave = () => cleanup.current();
    app.ownerWindow.addEventListener("pagehide", leave);
    const checkRoom = () => {
      if (current.current && current.current.room !== roomHash()) {
        cleanup.current();
      }
    };
    const unsubscribe = app.api.onChange(checkRoom);
    app.ownerWindow.addEventListener("hashchange", checkRoom);
    return () => {
      mounted.current = false;
      unsubscribe();
      app.ownerWindow.removeEventListener("hashchange", checkRoom);
      app.ownerWindow.removeEventListener("pagehide", leave);
      cleanup.current();
    };
  }, [app, roomHash]);
  useEffect(() => {
    cleanup.current();
  }, [drawingId, activeRoom]);
  const connect = async () => {
    if (!base) {
      setError("MCP is not configured for this installation.");
      return;
    }
    disconnect();
    setError("");
    setStatus("connecting");
    const generation = revision.current;
    const random = () =>
      Array.from(
        app.ownerWindow.crypto.getRandomValues(new Uint8Array(32)),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
    const token = random();
    const bridgeSecret = random();
    const room = roomHash();
    const connectedDrawing = drawingId;
    current.current = { token, revision: generation, room };
    const isCurrent = () =>
      !!mounted.current &&
      current.current?.revision === generation &&
      revision.current === generation &&
      latestDrawing.current === connectedDrawing &&
      roomHash() === room;
    try {
      const response = await app.ownerWindow.fetch(`${base}/pair`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ bridgeSecret }),
        signal: app.ownerWindow.AbortSignal.timeout(15000),
      });
      if (!response.ok) {
        throw new Error(`Could not connect MCP (${response.status})`);
      }
      const digest = Array.from(
        new Uint8Array(
          await app.ownerWindow.crypto.subtle.digest(
            "SHA-256",
            new TextEncoder().encode(token),
          ),
        ),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("");
      if (!isCurrent()) {
        return;
      }
      const url = new URL(`${base}/bridge/${digest}`);
      url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
      const socket = new app.ownerWindow.WebSocket(url, [
        "vedav-mcp",
        bridgeSecret,
      ]);
      current.current!.socket = socket;
      let queue: Promise<void> = Promise.resolve();
      socket.onmessage = (event) => {
        if (!isCurrent()) {
          cleanup.current();
          return;
        }
        let packet;
        try {
          packet = JSON.parse(event.data);
        } catch {
          return;
        }
        if (packet.type === "ready") {
          setStatus("connected");
          setCredentials({ token, url: `${base}/mcp` });
          return;
        }
        if (packet.type !== "command") {
          return;
        }
        queue = queue.then(async () => {
          let reply;
          try {
            reply = {
              id: packet.id,
              result: await runMcpCommand(
                app,
                packet.name,
                packet.arguments,
                isCurrent,
              ),
            };
          } catch (failure) {
            reply = { id: packet.id, error: (failure as Error).message };
          }
          if (
            isCurrent() &&
            socket.readyState === app.ownerWindow.WebSocket.OPEN
          ) {
            socket.send(JSON.stringify(reply));
          }
        });
      };
      socket.onerror = () => {
        if (isCurrent()) {
          setError("MCP connection failed. Please reconnect.");
        }
      };
      socket.onclose = () => {
        if (isCurrent()) {
          disconnect();
        }
      };
    } catch (failure) {
      if (isCurrent()) {
        disconnect();
        setError((failure as Error).message);
      }
    }
  };
  return {
    status,
    credentials,
    error,
    configured: !!base,
    connect,
    disconnect,
    ownerWindow: app.ownerWindow,
  };
};
export type McpConnectionController = ReturnType<typeof useMcpConnection>;
