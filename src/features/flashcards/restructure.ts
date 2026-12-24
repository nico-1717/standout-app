/**
 * «Merge» and «Split» (the website's fc_view.php, join / unjoin): a card that becomes a sub-card, or the other way
 * round, is a new row, and the old one is deleted. What belongs to it goes along: the pictures and audio, the files
 * still waiting to be sent, the examples, the answers given (the card's level) and its star. The server does the same when it receives the new row with `from_uuid`.
 */
import type { SqlDb } from '@/core/db/sqldb';
import type { SyncTable } from '@/core/sync/manifest';
import { enqueue } from '@/core/sync/outbox';
import type { WireValue } from '@/core/sync/types';

export type CardFamily = 'study' | 'vocab';

const TABLES = {
  study: {
    card: 'fc_study_cards',
    child: 'fc_study_subcards',
    examples: 'fc_study_examples',
    plays: 'fc_study_plays',
    favorites: 'fc_study_favorites',
    files: ['question_image', 'answer_image', 'question_audio', 'answer_audio'],
  },
  vocab: {
    card: 'fc_vocab_cards',
    child: 'fc_vocab_subcards',
    examples: 'fc_vocab_examples',
    plays: 'fc_vocab_plays',
    favorites: 'fc_vocab_favorites',
    files: ['image'],
  },
} as const satisfies Record<
  CardFamily,
  {
    card: SyncTable;
    child: SyncTable;
    examples: SyncTable;
    plays: SyncTable;
    favorites: SyncTable;
    files: readonly string[];
  }
>;

/** The card was made on this phone and the website has never seen it: it cannot look for it there. */
export function neverSent(db: SqlDb, table: SyncTable, uuid: string): boolean {
  const rows = db.all<{ state: string; is_create: number }>(
    'SELECT state, is_create FROM outbox WHERE tbl = ? AND uuid = ?',
    [table, uuid],
  );
  return rows.some((r) => r.is_create === 1) && rows.every((r) => r.state === 'pending');
}

/** Hands the files and the examples of `from` over to the row just made (`to`), before `from` is deleted. */
export function handOver(
  db: SqlDb,
  family: CardFamily,
  to: 'child' | 'card',
  toUuid: string,
  fromUuid: string,
  unsent: boolean,
  now: string,
): void {
  const T = TABLES[family];
  const [newTable, oldTable] = to === 'child' ? [T.child, T.card] : [T.card, T.child];
  const [newCol, oldCol] =
    to === 'child' ? ['child_uuid', 'card_uuid'] : ['card_uuid', 'child_uuid'];
  const files = T.files.join(', ');
  db.run(
    `UPDATE ${newTable} SET (${files}) = (SELECT ${files} FROM ${oldTable} WHERE uuid = ?) WHERE uuid = ?`,
    [fromUuid, toUuid],
  );
  db.run('UPDATE media_queue SET tbl = ?, row_uuid = ? WHERE tbl = ? AND row_uuid = ?', [
    newTable,
    toUuid,
    oldTable,
    fromUuid,
  ]);
  const mine = db.all<{ uuid: string }>(`SELECT uuid FROM ${T.examples} WHERE ${oldCol} = ?`, [
    fromUuid,
  ]);
  db.run(`UPDATE ${T.examples} SET ${oldCol} = NULL, ${newCol} = ? WHERE ${oldCol} = ?`, [
    toUuid,
    fromUuid,
  ]);
  // a card the website has never seen has no answers there to follow it
  if (!unsent)
    for (const table of [T.plays, T.favorites])
      db.run(`UPDATE ${table} SET ${oldCol} = NULL, ${newCol} = ? WHERE ${oldCol} = ?`, [
        toUuid,
        fromUuid,
      ]);
  if (!unsent) return;
  // the old card will never reach the website: its examples, not sent either, are sent as the new card's
  for (const e of mine) {
    const queued = db.all<{ seq: number; patch: string }>(
      `SELECT seq, patch FROM outbox WHERE tbl = ? AND uuid = ? AND state = 'pending' ORDER BY seq`,
      [T.examples, e.uuid],
    );
    if (!queued.length) continue;
    const patch = Object.assign(
      {},
      ...queued.map((q) => JSON.parse(q.patch) as Record<string, WireValue>),
    ) as Record<string, WireValue>;
    for (const q of queued) db.run('DELETE FROM outbox WHERE seq = ?', [q.seq]);
    enqueue(
      db,
      {
        table: T.examples,
        uuid: e.uuid,
        op: 'upsert',
        isCreate: true,
        patch: { ...patch, [oldCol]: null, [newCol]: toUuid },
      },
      now,
    );
  }
}

/**
 * The places to write so that `uuid` sits right under `after`: only the cards that have to move down (the numbers
 * already far enough stay as they are). `list` is in the order of the deck, without `uuid`.
 */
export function placeAfter(
  list: readonly { uuid: string; custom_order: number }[],
  uuid: string,
  after: string,
): { uuid: string; n: number }[] {
  const at = list.findIndex((c) => c.uuid === after);
  if (at < 0) return [];
  let last = list[at]!.custom_order + 1;
  const out = [{ uuid, n: last }];
  for (const c of list.slice(at + 1)) {
    if (c.custom_order > last) break;
    last++;
    out.push({ uuid: c.uuid, n: last });
  }
  return out;
}
