/**
 * Autoguardado de la cola de audios en el navegador (IndexedDB).
 *
 * Por qué IndexedDB y no localStorage: los audios pueden pesar varios MB y localStorage solo
 * admite texto (~5 MB en total). IndexedDB guarda los archivos reales, así que al recargar la
 * página la cola vuelve con sus audios y se puede retomar la auditoría (por ejemplo, cuando se
 * agota la cuota de Gemini y hay que esperar a que se renueve).
 *
 * Diseño:
 *  - store "meta":  un solo registro "queue" con los datos de cada audio (tienda, fecha, estado,
 *                   resultado de la IA…) y cuál estaba seleccionado.
 *  - store "files": el archivo de audio de cada item, por id. Se escribe una sola vez; los
 *                   cambios posteriores de datos solo reescriben el registro "meta" (liviano).
 *
 * Todo es "best effort": si IndexedDB no está disponible (modo privado, bloqueado, lleno) nada
 * se rompe — la app sigue funcionando igual que antes, solo que sin autoguardado.
 */

const DB_NAME = 'ivoo-mystery-shopper';
const DB_VERSION = 1;
const META_STORE = 'meta';
const FILES_STORE = 'files';
const QUEUE_KEY = 'queue';

/** Mínimo que necesita saber este módulo de un item de la cola. */
export interface QueueItemLike {
  id: string;
  name?: string;
  status: string;
  file?: File;
  objectUrl?: string;
}

export interface LoadedQueue<T> {
  items: Array<Omit<T, 'file' | 'objectUrl'> & { file?: File }>;
  activeId: string;
}

export interface SyncResult {
  ok: boolean;
  error?: string;
}

// ids cuyo archivo ya está guardado, para no reescribir blobs grandes en cada cambio.
const savedFileIds = new Set<string>();

function idbAvailable(): boolean {
  try {
    return typeof indexedDB !== 'undefined' && indexedDB !== null;
  } catch {
    return false;
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE);
      if (!db.objectStoreNames.contains(FILES_STORE)) db.createObjectStore(FILES_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('No se pudo abrir IndexedDB'));
    req.onblocked = () => reject(new Error('IndexedDB bloqueado por otra pestaña'));
  });
}

function reqToPromise<R>(req: IDBRequest<R>): Promise<R> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Transacción cancelada'));
  });
}

/** Quita lo que no se puede (o no conviene) serializar: el File va aparte y la URL es temporal. */
function toMeta<T extends QueueItemLike>(item: T): Record<string, unknown> {
  const { file, objectUrl, ...rest } = item;
  return { ...rest, hasFile: !!file };
}

/**
 * Guarda la cola completa. Escribe los archivos nuevos, borra los de items eliminados y
 * actualiza el registro de datos.
 */
export function syncQueue<T extends QueueItemLike>(items: T[], activeId: string): Promise<SyncResult> {
  // Se encadenan para que dos guardados seguidos nunca se pisen entre sí: el último siempre gana.
  const run = syncChain.then(() => doSync(items, activeId));
  syncChain = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

let syncChain: Promise<unknown> = Promise.resolve();

async function doSync<T extends QueueItemLike>(items: T[], activeId: string): Promise<SyncResult> {
  if (!idbAvailable()) return { ok: false, error: 'IndexedDB no disponible' };
  try {
    const db = await openDb();
    try {
      // 1) archivos nuevos (una transacción por archivo: un fallo no arrastra a los demás)
      let firstFileError: string | undefined;
      for (const item of items) {
        if (item.file && !savedFileIds.has(item.id)) {
          try {
            const tx = db.transaction(FILES_STORE, 'readwrite');
            tx.objectStore(FILES_STORE).put(item.file, item.id);
            await txDone(tx);
            savedFileIds.add(item.id);
          } catch (err: any) {
            firstFileError =
              firstFileError ||
              (err?.name === 'QuotaExceededError'
                ? 'El navegador no tiene espacio suficiente para guardar todos los audios.'
                : `No se pudo guardar el audio "${item.name ?? item.id}": ${err?.message || err}`);
          }
        }
      }

      // 2) borrar archivos de items que ya no existen en la cola
      const keepIds = new Set(items.map((i) => i.id));
      const existingKeys = (await reqToPromise(
        db.transaction(FILES_STORE).objectStore(FILES_STORE).getAllKeys()
      )) as string[];
      const stale = existingKeys.filter((k) => !keepIds.has(String(k)));
      if (stale.length > 0) {
        const tx = db.transaction(FILES_STORE, 'readwrite');
        for (const k of stale) {
          tx.objectStore(FILES_STORE).delete(k);
          savedFileIds.delete(String(k));
        }
        await txDone(tx);
      }

      // 3) datos de la cola
      const metaItems = items.map((i) => {
        const meta = toMeta(i);
        // si el archivo no pudo guardarse, no prometemos restaurarlo
        if (i.file && !savedFileIds.has(i.id)) meta.hasFile = false;
        return meta;
      });
      const tx = db.transaction(META_STORE, 'readwrite');
      tx.objectStore(META_STORE).put({ items: metaItems, activeId, savedAt: Date.now() }, QUEUE_KEY);
      await txDone(tx);

      return firstFileError ? { ok: false, error: firstFileError } : { ok: true };
    } finally {
      db.close();
    }
  } catch (err: any) {
    return {
      ok: false,
      error: err?.name === 'QuotaExceededError'
        ? 'El navegador no tiene espacio suficiente para guardar todos los audios.'
        : `No se pudo autoguardar: ${err?.message || err}`,
    };
  }
}

/** Lee la cola guardada (con sus archivos). Devuelve null si no hay nada o no se puede leer. */
export async function loadQueue<T extends QueueItemLike>(): Promise<LoadedQueue<T> | null> {
  if (!idbAvailable()) return null;
  try {
    const db = await openDb();
    try {
      const record = (await reqToPromise(
        db.transaction(META_STORE).objectStore(META_STORE).get(QUEUE_KEY)
      )) as { items?: Array<Record<string, any>>; activeId?: string } | undefined;
      if (!record || !Array.isArray(record.items) || record.items.length === 0) return null;

      const items: LoadedQueue<T>['items'] = [];
      for (const raw of record.items) {
        const { hasFile, ...meta } = raw;
        let file: File | undefined;
        if (hasFile) {
          const stored = await reqToPromise(
            db.transaction(FILES_STORE).objectStore(FILES_STORE).get(String(raw.id))
          );
          if (stored instanceof Blob) {
            file = stored as File;
            savedFileIds.add(String(raw.id));
          }
        }
        items.push({ ...(meta as any), file });
      }
      return { items, activeId: record.activeId || '' };
    } finally {
      db.close();
    }
  } catch (err) {
    console.warn('[Autoguardado] No se pudo leer la cola guardada:', err);
    return null;
  }
}

/** Pide al navegador que no borre estos datos por falta de espacio (best effort). */
export async function requestPersistentStorage(): Promise<void> {
  try {
    await navigator.storage?.persist?.();
  } catch {
    /* no crítico */
  }
}
