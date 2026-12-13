"use client";

export interface OfflineOutboxItem {
  id: string;
  kind: "daily_observation" | "daily_non_obs";
  title: string;
  endpoint: string;
  payload: Record<string, unknown>;
  queuedAt: string;
}

const DB_NAME = "quaso_offline_v1";
const STORE_NAME = "outbox";
const OUTBOX_EVENT = "quaso-outbox-updated";

function notifyOutboxChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(OUTBOX_EVENT));
  }
}

export function onOutboxChange(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(OUTBOX_EVENT, cb);
  return () => window.removeEventListener(OUTBOX_EVENT, cb);
}

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

export async function enqueueOfflineReport(input: {
  kind: OfflineOutboxItem["kind"];
  title: string;
  endpoint?: string;
  payload: Record<string, unknown>;
}): Promise<OfflineOutboxItem> {
  const item: OfflineOutboxItem = {
    id: crypto.randomUUID(),
    kind: input.kind,
    title: input.title,
    endpoint: input.endpoint || "/api/reports/daily",
    payload: input.payload,
    queuedAt: new Date().toISOString(),
  };
  const db = await openOutboxDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("Could not store offline report."));
  });
  db.close();
  notifyOutboxChanged();
  return item;
}

export async function listOfflineOutbox(): Promise<OfflineOutboxItem[]> {
  try {
    const db = await openOutboxDb();
    const list = await new Promise<OfflineOutboxItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineOutboxItem[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return list.sort((a, b) => a.queuedAt.localeCompare(b.queuedAt));
  } catch {
    return [];
  }
}

export async function removeOfflineOutboxItem(id: string): Promise<void> {
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyOutboxChanged();
  } catch {
    // ignore
  }
}

export async function clearOfflineDrafts(): Promise<void> {
  try {
    const db = await openOutboxDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    notifyOutboxChanged();
  } catch {
    // ignore
  }
}

export async function flushOfflineOutbox(): Promise<{ sent: number; remaining: number }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    const items = await listOfflineOutbox();
    return { sent: 0, remaining: items.length };
  }
  const items = await listOfflineOutbox();
  let sent = 0;
  for (const item of items) {
    try {
      const res = await fetch(item.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        await removeOfflineOutboxItem(item.id);
        sent++;
      } else if (res.status >= 400 && res.status < 500 && res.status !== 408 && res.status !== 429) {
        // Validation error — keep in outbox for user inspection
        continue;
      } else {
        break;
      }
    } catch {
      // Still offline or transient drop
      break;
    }
  }
  const remainingList = await listOfflineOutbox();
  return { sent, remaining: remainingList.length };
}
