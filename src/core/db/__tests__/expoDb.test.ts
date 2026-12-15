/**
 * Opening the phone's encrypted database. The case that matters: a new iPhone set up from the old one has the
 * database FILE but not its key (the key is «this device only»). The app must start anyway, with an empty
 * database that the first sync fills, instead of stopping there.
 */
const mockFiles = new Map<string, string>(); // name -> key it was made with
const mockDeleted: string[] = [];
let mockStored: string | null = null;

jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: async () => mockStored,
  setItemAsync: async (_k: string, v: string) => {
    mockStored = v;
  },
  deleteItemAsync: async () => {
    mockStored = null;
  },
}));
jest.mock('expo-crypto', () => ({ getRandomBytes: () => new Uint8Array(32).fill(7) }));
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async (name: string) => {
    let key = '';
    let open = true;
    return {
      execSync(sql: string) {
        const m = /PRAGMA key = "x'(\w+)'"/.exec(sql);
        if (m) {
          key = m[1]!;
          return;
        }
        if (!mockFiles.has(name)) mockFiles.set(name, key);
        if (mockFiles.get(name) !== key) throw new Error('file is not a database');
      },
      getFirstSync(sql: string) {
        if (sql.includes('cipher_version')) return { cipher_version: '4.6' };
        if (!mockFiles.has(name)) mockFiles.set(name, key);
        if (mockFiles.get(name) !== key) throw new Error('file is not a database');
        return { n: 0 };
      },
      runSync: () => ({ changes: 0 }),
      getAllSync: () => [],
      closeSync() {
        if (!open) throw new Error('closed');
        open = false;
      },
    };
  },
  deleteDatabaseAsync: async (name: string) => {
    mockDeleted.push(name);
    mockFiles.delete(name);
  },
}));

import { openEncryptedDb } from '../expoDb';

beforeEach(() => {
  mockFiles.clear();
  mockDeleted.length = 0;
  mockStored = null;
});

test('a new phone: makes the key and the database', async () => {
  const reset = jest.fn();
  const r = await openEncryptedDb(reset);
  expect(r.db).toBeTruthy();
  expect(reset).not.toHaveBeenCalled();
  expect(mockDeleted).toEqual([]);
});

test('the same phone: opens the database it already has', async () => {
  (await openEncryptedDb()).close();
  const reset = jest.fn();
  await openEncryptedDb(reset);
  expect(reset).not.toHaveBeenCalled();
  expect(mockDeleted).toEqual([]);
});

test('a phone set up from the old one (file without its key): the database is made again, empty', async () => {
  mockFiles.set('standout.db', 'the-old-phone-key');
  const reset = jest.fn();
  const r = await openEncryptedDb(reset);
  expect(r.db).toBeTruthy();
  expect(reset).toHaveBeenCalledWith('file is not a database');
  expect(mockDeleted).toEqual(['standout.db']);
  expect(mockFiles.get('standout.db')).toBe('07'.repeat(32));
});
