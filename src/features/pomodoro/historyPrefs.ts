import type { SqlDb } from '@/core/db/sqldb';
import { getState, setState } from '@/core/sync/engine';

import { NO_FILTERS, type Filters } from './historyLogic';

export const VIEWS = ['list', 'day', 'week', 'month', 'projects'] as const;
export type HistoryView = (typeof VIEWS)[number];

export interface SavedView {
  name: string;
  filters: Filters;
}

const VIEW = 'pomodoro_history_view';
const SAVED = 'pomodoro_history_saved';

/** The last view and the saved ones: kept on this phone (the website keeps its own in the browser). */
export const historyPrefs = {
  view(db: SqlDb): HistoryView {
    const v = getState(db, VIEW);
    return VIEWS.find((x) => x === v) ?? 'list';
  },
  setView: (db: SqlDb, v: HistoryView) => setState(db, VIEW, v),
  saved(db: SqlDb): SavedView[] {
    try {
      const raw = JSON.parse(getState(db, SAVED) ?? '[]') as unknown;
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((x): x is SavedView => typeof (x as SavedView | null)?.name === 'string')
        .map((x) => ({ name: x.name, filters: { ...NO_FILTERS, ...x.filters } }));
    } catch {
      return [];
    }
  },
  setSaved: (db: SqlDb, list: SavedView[]) => setState(db, SAVED, JSON.stringify(list)),
};
