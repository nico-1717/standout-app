import * as SQLite from 'expo-sqlite';
import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import type { SqlDb, SqlValue } from './sqldb';

/**
 * Il database vero del telefono: expo-sqlite (SQLCipher) dietro l'interfaccia SqlDb.
 *
 * PERCHÉ la chiave sta in SecureStore: il file del database è cifrato (SQLCipher, AES-256);
 * la chiave è casuale, nasce al primo avvio e vive nel Keychain (iOS) / Keystore (Android),
 * cioè fuori dal file. Chi copia il file senza il telefono sbloccato non legge nulla.
 * Non dipende da una password dell'utente: così non si perde il database se la cambia.
 */
const KEY_NAME = 'standout.db.key.v1';
const DB_NAME = 'standout.db';

async function loadOrCreateKey(): Promise<string> {
  const existing = await SecureStore.getItemAsync(KEY_NAME);
  if (existing) return existing;
  const bytes = Crypto.getRandomBytes(32);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, hex, {
    // Solo dopo il primo sblocco e solo su questo telefono (non finisce nei backup in chiaro).
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
  });
  return hex;
}

export class DbNotEncryptedError extends Error {
  constructor() {
    super('SQLCipher non attivo: il database NON sarebbe cifrato');
  }
}

/** Adatta un database expo-sqlite all'interfaccia SqlDb (tutta sincrona: il motore di sync non aspetta). */
export function wrapExpoDb(raw: SQLite.SQLiteDatabase): SqlDb {
  let depth = 0;
  return {
    exec(sql) {
      raw.execSync(sql);
    },
    run(sql, params: SqlValue[] = []) {
      const r = raw.runSync(sql, params);
      return { changes: r.changes };
    },
    all<T>(sql: string, params: SqlValue[] = []) {
      return raw.getAllSync(sql, params) as T[];
    },
    transaction<T>(fn: () => T): T {
      // Transazioni annidate = punti di salvataggio, così un `transaction` dentro un altro non rompe.
      const name = `sp${depth}`;
      raw.execSync(depth === 0 ? 'BEGIN IMMEDIATE' : `SAVEPOINT ${name}`);
      depth++;
      try {
        const out = fn();
        depth--;
        raw.execSync(depth === 0 ? 'COMMIT' : `RELEASE ${name}`);
        return out;
      } catch (e) {
        depth--;
        raw.execSync(depth === 0 ? 'ROLLBACK' : `ROLLBACK TO ${name}; RELEASE ${name}`);
        throw e;
      }
    },
  };
}

/**
 * Apre (o crea) il database cifrato. Se SQLCipher non c'è (Expo Go, build sbagliata) si ferma:
 * senza questo controllo `PRAGMA key` non darebbe errore e i dati finirebbero in chiaro.
 *
 * A database that this key cannot read (a new iPhone set up from the old one: the file comes along, but the key
 * stays on the old phone, because it is «this device only») is only a copy of what is on the server: it is deleted
 * and made again empty, and the first sync brings everything back. Before, the app stopped there, empty, and never
 * synced.
 */
export async function openEncryptedDb(
  onReset?: (why: string) => void,
): Promise<{ db: SqlDb; close: () => void }> {
  const key = await loadOrCreateKey();
  const first = await openWithKey(key);
  if (first.ok) return first.db;
  onReset?.(first.why);
  await SQLite.deleteDatabaseAsync(DB_NAME);
  const again = await openWithKey(key);
  if (again.ok) return again.db;
  throw new Error(`database: ${again.why}`);
}

async function openWithKey(
  key: string,
): Promise<{ ok: true; db: { db: SqlDb; close: () => void } } | { ok: false; why: string }> {
  const raw = await SQLite.openDatabaseAsync(DB_NAME);
  // La chiave è esadecimale (solo 0-9a-f): nessun carattere da proteggere nel PRAGMA.
  raw.execSync(`PRAGMA key = "x'${key}'"`);
  const v = raw.getFirstSync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (!v || !v.cipher_version) {
    raw.closeSync();
    throw new DbNotEncryptedError();
  }
  try {
    // the first real read: with the wrong key SQLCipher says «file is not a database» here
    raw.getFirstSync('SELECT count(*) AS n FROM sqlite_master');
    raw.execSync('PRAGMA journal_mode = WAL');
    raw.execSync('PRAGMA foreign_keys = ON');
  } catch (e) {
    try {
      raw.closeSync();
    } catch {
      // already closed: nothing to do
    }
    return { ok: false, why: String((e as Error)?.message ?? e).slice(0, 200) };
  }
  return { ok: true, db: { db: wrapExpoDb(raw), close: () => raw.closeSync() } };
}

/** Per il logout con cancellazione: chiude e rimuove il file e la chiave. */
export async function destroyDatabase(): Promise<void> {
  await SQLite.deleteDatabaseAsync(DB_NAME);
  await SecureStore.deleteItemAsync(KEY_NAME);
}
