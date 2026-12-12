import type { ChatMessage, PersonaMode } from '../types/jarvis';

const DB_NAME = 'jarvis2_mark_ii_db';
const DB_VERSION = 1;
const STORE_MESSAGES = 'messages';
const STORE_OFFLINE_QUEUE = 'offline_queue';
const MAX_STORED_MESSAGES = 250;

export interface OfflineQueuedCommand {
  id: string;
  text: string;
  persona: PersonaMode;
  createdAt: number;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_MESSAGES)) {
        const msgStore = db.createObjectStore(STORE_MESSAGES, { keyPath: 'id' });
        msgStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(STORE_OFFLINE_QUEUE)) {
        const qStore = db.createObjectStore(STORE_OFFLINE_QUEUE, { keyPath: 'id' });
        qStore.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
  });
}

export async function loadSavedMessages(): Promise<ChatMessage[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_MESSAGES, 'readonly');
      const store = tx.objectStore(STORE_MESSAGES);
      const req = store.getAll();
      req.onsuccess = () => {
        const rows = (req.result as ChatMessage[]) || [];
        rows.sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows.slice(-MAX_STORED_MESSAGES));
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function persistMessage(message: ChatMessage): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MESSAGES, 'readwrite');
      const store = tx.objectStore(STORE_MESSAGES);
      // Avoid bloating IndexedDB with multi-MB inline thumbnails if very large
      const compact: ChatMessage = {
        ...message,
        previewDataUrl:
          message.previewDataUrl && message.previewDataUrl.length < 350_000
            ? message.previewDataUrl
            : undefined,
      };
      store.put(compact);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Non-fatal persistence failure
  }
}

export async function clearSavedMessages(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_MESSAGES, 'readwrite');
      tx.objectStore(STORE_MESSAGES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export async function enqueueOfflineCommand(
  text: string,
  persona: PersonaMode
): Promise<OfflineQueuedCommand> {
  const item: OfflineQueuedCommand = {
    id: `oq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    text,
    persona,
    createdAt: Date.now(),
  };
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_OFFLINE_QUEUE, 'readwrite');
      tx.objectStore(STORE_OFFLINE_QUEUE).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
  return item;
}

export async function listOfflineQueue(): Promise<OfflineQueuedCommand[]> {
  try {
    const db = await openDatabase();
    return await new Promise((resolve) => {
      const tx = db.transaction(STORE_OFFLINE_QUEUE, 'readonly');
      const req = tx.objectStore(STORE_OFFLINE_QUEUE).getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineQueuedCommand[]) || [];
        items.sort((a, b) => a.createdAt - b.createdAt);
        resolve(items);
      };
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function removeOfflineCommand(id: string): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_OFFLINE_QUEUE, 'readwrite');
      tx.objectStore(STORE_OFFLINE_QUEUE).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}

export function buildMarkdownTranscript(messages: ChatMessage[]): string {
  const header = `# J.A.R.V.I.S. 2.0 (Mark II) — Neural Session Transcript\nExported: ${new Date().toLocaleString()}\n\n---\n\n`;
  const body = messages
    .map((m) => {
      const ts = new Date(m.createdAt).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const speaker = m.role === 'user' ? `**Aarav (${ts})**` : `**J.A.R.V.I.S. 2.0 (${ts})**`;
      const tags = m.hudTag ? ` _[${m.hudTag}]_` : '';
      return `### ${speaker}${tags}\n\n${m.text}\n`;
    })
    .join('\n---\n\n');
  return header + body;
}

export function exportChatAsMarkdown(messages: ChatMessage[]): boolean {
  if (!messages.length) return false;
  const md = buildMarkdownTranscript(messages);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  a.href = url;
  a.download = `jarvis-transcript-${stamp}.md`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}
