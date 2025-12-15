import { openDB } from './idb-lite';
import { ModelEntry } from './types';

const DB_NAME = 'aokero-models';
const DB_STORE = 'models';
const CACHE_NAME = 'aokero-model-cache-v1';

export interface CachedModelMeta {
  id: string;
  version: string;
  sha256: string;
  size: number;
}

export async function getDb() {
  return openDB(DB_NAME, 1, (db) => {
    db.createObjectStore(DB_STORE, { keyPath: 'id' });
  });
}

export async function saveModelMeta(meta: CachedModelMeta) {
  const db = await getDb();
  await db.put(DB_STORE, meta);
}

export async function listModelMeta(): Promise<CachedModelMeta[]> {
  const db = await getDb();
  return db.getAll(DB_STORE);
}

export async function clearModelCache() {
  const db = await getDb();
  await db.clear(DB_STORE);
  await caches.delete(CACHE_NAME);
}

export async function cacheModel(entry: ModelEntry, onProgress: (p: number) => void): Promise<Response> {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch(entry.file_path);
  if (!response.ok || !response.body) throw new Error('Model fetch failed');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;
  const total = Number(response.headers.get('Content-Length') || (entry.file_size_mb * 1024 * 1024));
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.length;
      onProgress(Math.min(1, received / total));
    }
  }
  const blob = new Blob(chunks);
  const buffer = await blob.arrayBuffer();
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer)).map((b) => b.toString(16).padStart(2, '0')).join('');
  if (entry.sha256 !== 'N/A' && hashArray !== entry.sha256.toLowerCase()) {
    throw new Error('Model integrity check failed');
  }
  const resp = new Response(blob, { headers: { 'Content-Type': 'application/octet-stream' } });
  await cache.put(entry.file_path, resp.clone());
  await saveModelMeta({ id: entry.model_id, version: entry.version, sha256: entry.sha256, size: blob.size });
  return resp;
}

export async function fetchModel(entry: ModelEntry, onProgress: (p: number) => void): Promise<Response> {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(entry.file_path);
  if (cached) return cached;
  return cacheModel(entry, onProgress);
}

export async function storageUsage(): Promise<number> {
  const metas = await listModelMeta();
  return metas.reduce((s, m) => s + m.size, 0);
}
