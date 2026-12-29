import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import {} from 'react-native';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { useTheme } from '@/core/theme/ThemeProvider';
import { CalendarsView } from '@/features/planner/CalendarsView';
import { CategoriesView } from '@/features/planner/CategoriesView';
import { PeopleView } from '@/features/planner/PeopleView';
import { plannerTheme, sheetTheme } from '@/features/planner/plannerTheme';
import { ListHead, SheetPanel } from '@/features/planner/sheetUi';
import { localToday } from '@/features/tasks/groups';
import { WritingScroll } from '@/ui/keyboard';

const VIEWS = ['calendars', 'categories', 'people'] as const;
type View = (typeof VIEWS)[number];
const TITLE: Record<View, string> = {
  calendars: 'planner.calendari',
  categories: 'planner.categorie',
  people: 'planner.persone_e_luoghi',
};

/**
 * Il foglio che si apre dal filtro (i calendari) e dalle impostazioni: i calendari, le categorie, le persone e i luoghi.
 * `?view=` dice da quale si parte; dai calendari si va agli altri e si torna indietro.
 */
export default function PlannerManage() {
  const th = useTheme();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ view?: string }>();
  const start = VIEWS.find((v) => v === params.view) ?? 'calendars';
  const [view, setView] = useState<View>(start);
  const { services, version, changed, uiStyle, plannerSettings, account } = useApp();
  const { palette, contrast_level: contrast } = plannerSettings;
  const page = useMemo(
    () => plannerTheme(uiStyle, th, palette, contrast),
    [uiStyle, th, palette, contrast],
  );
  const pt = useMemo(() => sheetTheme(page, null), [page]);
  const repo = services?.planner ?? null;
  const book = services?.book ?? null;
  if (!repo) return null;
  const close = () => router.back();
  const today = localToday();
  const common = { pt, page, repo, today, version, changed };
  return (
    <SheetPanel
      pt={pt}
      bg={pt.sheet}
      tall
      onBackdrop={close}
      onClose={close}
      head={
        <ListHead
          pt={pt}
          title={t(TITLE[view])}
          onBack={view === start ? undefined : () => setView(start)}
          backLabel={t(TITLE[start])}
          done={t('comune.fine')}
          onDone={close}
        />
      }
    >
      <WritingScroll
        key={view}
        testID={`manage-${view}`}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 44 }}
      >
        {view === 'calendars' ? (
          <CalendarsView
            {...common}
            links={[
              {
                icon: 'tag',
                label: t('planner.categorie'),
                testID: 'manage-to-categories',
                onPress: () => setView('categories'),
              },
              {
                icon: 'people',
                label: t('planner.persone_e_luoghi'),
                testID: 'manage-to-people',
                onPress: () => setView('people'),
              },
            ]}
          />
        ) : view === 'categories' ? (
          <CategoriesView {...common} />
        ) : book ? (
          <PeopleView {...common} book={book} search={account} lang={i18n.language} />
        ) : null}
      </WritingScroll>
    </SheetPanel>
  );
}
