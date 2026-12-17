import type { Socket } from "socket.io-client";

type OwnerWindow = Window & typeof globalThis;
type Listener = (...args: any[]) => void;
export const roomCapability = async (key: string, ownerWindow: OwnerWindow) =>
  Array.from(
    new Uint8Array(
      await ownerWindow.crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(`vedav-room:${key}`),
      ),
    ),
    (byte) => byte.toString(16).padStart(2, "0"),
  ).join("");

// A small event adapter preserves the existing encrypted collaboration protocol.
// The Cloudflare transport is a native WebSocket, not a Socket.IO endpoint.
export class CloudflareSocket {
  id?: string;
  connected = false;
  private socket?: WebSocket;
  private listeners = new Map<string, Set<Listener>>();
  private stopped = false;
  private retry = 0;
  private timer?: number;
  constructor(
    private url: string,
    private capability: string,
    private ownerWindow: OwnerWindow,
  ) {
    this.connect();
  }
  private connect() {
    if (this.stopped) {
      return;
    }
    const socket = new this.ownerWindow.WebSocket(this.url, [
      "vedav-collab",
      this.capability,
    ]);
    this.socket = socket;
    socket.onopen = () => {
      this.connected = true;
      this.retry = 0;
    };
    socket.onmessage = (event) => {
      if (event.data === "pong") {
        return;
      }
      try {
        const packet = JSON.parse(event.data, (_key, value) => {
          if (value && typeof value.$binary === "string") {
            const binary = this.ownerWindow.atob(value.$binary);
            return Uint8Array.from(binary, (char) => char.charCodeAt(0)).buffer;
          }
          return value;
        });
        if (packet.event === "init-room") {
          this.id = packet.args[0];
        }
        this.dispatch(packet.event, ...packet.args);
      } catch {
        /* malformed packets do not reach the drawing */
      }
    };
    socket.onerror = () =>
      this.dispatch(
        "connect_error",
        new Error("VeDav collaboration connection failed"),
      );
    socket.onclose = () => {
      this.connected = false;
      this.dispatch("disconnect");
      if (!this.stopped) {
        this.timer = this.ownerWindow.setTimeout(
          () => this.connect(),
          Math.min(30000, 1000 * 2 ** this.retry++),
        );
      }
    };
  }
  private dispatch(event: string, ...args: any[]) {
    for (const listener of [...(this.listeners.get(event) ?? [])]) {
      listener(...args);
    }
  }
  on(event: string, listener: Listener) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
    return this;
  }
  once(event: string, listener: Listener) {
    const once: Listener = (...args) => {
      this.off(event, once);
      listener(...args);
    };
    return this.on(event, once);
  }
  off(event: string, listener?: Listener) {
    if (listener) {
      this.listeners.get(event)?.delete(listener);
    } else {
      this.listeners.delete(event);
    }
    return this;
  }
  emit(event: string, ...args: any[]) {
    if (this.socket?.readyState === this.ownerWindow.WebSocket.OPEN) {
      this.socket.send(
        JSON.stringify({ event, args }, (_key, value) => {
          if (
            value instanceof this.ownerWindow.ArrayBuffer ||
            this.ownerWindow.ArrayBuffer.isView(value)
          ) {
            const bytes =
              value instanceof this.ownerWindow.ArrayBuffer
                ? new Uint8Array(value)
                : new Uint8Array(
                    value.buffer,
                    value.byteOffset,
                    value.byteLength,
                  );
            let binary = "";
            for (let i = 0; i < bytes.length; i += 8192) {
              binary += String.fromCharCode(...bytes.subarray(i, i + 8192));
            }
            return { $binary: this.ownerWindow.btoa(binary) };
          }
          return value;
        }),
      );
    }
    return this;
  }
  close() {
    this.stopped = true;
    this.ownerWindow.clearTimeout(this.timer);
    this.socket?.close();
    this.connected = false;
    this.listeners.clear();
    return this;
  }
}
export const createCloudflareSocket = async (
  base: string,
  roomId: string,
  key: string,
  ownerWindow: OwnerWindow,
): Promise<Socket> => {
  const url = new URL(`${base.replace(/\/$/, "")}/rooms/${roomId}/socket`);
  url.protocol = url.protocol === "http:" ? "ws:" : "wss:";
  return new CloudflareSocket(
    url.href,
    await roomCapability(key, ownerWindow),
    ownerWindow,
  ) as unknown as Socket;
};
