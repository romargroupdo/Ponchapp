"use client";

/**
 * Cola de ponches tomados sin conexión (IndexedDB del kiosco).
 * Cada ponche guarda el vector facial, la prueba de vida, la miniatura y la hora del
 * dispositivo corregida con el desfase medido contra el servidor. Al volver la conexión
 * se envían en orden; `clientUuid` evita duplicados si un envío se repite.
 * El servidor rechaza los de más de 7 días y deja todos para revisión del supervisor.
 */

export type QueuedPunch = {
  clientUuid: string;
  embedding: number[];
  liveness: { method: "blink" | "head_turn" | "passive"; score: number };
  evidence?: string;
  /** Hora del ponche (reloj del dispositivo + desfase con el servidor), ISO con zona */
  capturedAt: string;
  attempts: number;
};

const DB_NAME = "ponchapp-kiosk";
const STORE = "punches";
/** Igual que el servidor: más viejos que esto ya no se aceptan */
export const MAX_QUEUE_AGE_MS = 7 * 24 * 60 * 60 * 1000;
/** Tope de ponches guardados (evita llenar el disco si el kiosco pasa días sin red) */
export const MAX_QUEUE_SIZE = 2000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: "clientUuid" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode);
      const req = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export async function enqueuePunch(p: Omit<QueuedPunch, "attempts">): Promise<void> {
  if ((await countQueued()) >= MAX_QUEUE_SIZE) throw new Error("La cola sin conexión está llena");
  await tx("readwrite", (s) => s.put({ ...p, attempts: 0 } satisfies QueuedPunch));
}

/** Ponches pendientes, del más viejo al más nuevo (el orden importa para el tipo de ponche) */
export async function listQueued(): Promise<QueuedPunch[]> {
  const all = await tx<QueuedPunch[]>("readonly", (s) => s.getAll());
  return all.sort((a, b) => a.capturedAt.localeCompare(b.capturedAt));
}

export async function removeQueued(clientUuid: string): Promise<void> {
  await tx("readwrite", (s) => s.delete(clientUuid));
}

export async function bumpAttempts(p: QueuedPunch): Promise<void> {
  await tx("readwrite", (s) => s.put({ ...p, attempts: p.attempts + 1 }));
}

export async function countQueued(): Promise<number> {
  return tx<number>("readonly", (s) => s.count());
}

/** ¿El error de fetch es falta de red (y no una respuesta del servidor)? */
export function isNetworkError(e: unknown): boolean {
  if (e instanceof TypeError) return true; // fetch sin red
  if (e instanceof DOMException && (e.name === "TimeoutError" || e.name === "AbortError")) return true; // el servidor no respondió a tiempo
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/**
 * Qué hacer con un ponche de la cola según la respuesta del servidor:
 * - "done": el servidor ya decidió (registrado, duplicado, no reconocido, vencido o inválido) → se quita.
 * - "retry": error del servidor o de red → se intenta más tarde.
 * - "stop": el kiosco ya no está vinculado → no seguir intentando hasta volver a vincular.
 */
export function syncOutcome(httpStatus: number, body: { status?: string } | null): "done" | "retry" | "stop" {
  if (httpStatus === 401) return "stop";
  if (httpStatus >= 500 || httpStatus === 429) return "retry";
  if (httpStatus === 400) return "done";
  const s = body?.status;
  if (s === "ok" || s === "duplicate" || s === "no_match" || s === "ambiguous" || s === "expired") return "done";
  return "retry";
}
