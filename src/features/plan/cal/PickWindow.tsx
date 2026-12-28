import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { useApp } from '@/core/app/AppProvider';
import { ProjectTree } from '@/features/projects/ProjectTree';

import { soundsLike } from '../calModel';
import { useCal, type CalPage } from './api';

/** Choosing a project: the selector of the whole app. The projects whose name is said in `like` come first. */
export function PickWindow({ none, value, like, onPick }: Extract<CalPage, { kind: 'pick' }>) {
  const { model, back } = useCal();
  const { services, changed } = useApp();
  const { t } = useTranslation();
  const { projects } = services!;
  const [top] = useState(() => (like ? soundsLike(like, model.pens.values()) : []));
  // one made here is chosen when the calendar knows it
  const [made, setMade] = useState<string | null>(null);
  const ready = made !== null && model.pens.has(made);
  useEffect(() => {
    if (!ready) return;
    onPick(made);
    back();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return (
    <ProjectTree
      title={t('cal.quale_progetto')}
      projects={projects.all()}
      value={value ?? null}
      noneLabel={none ? t('cal.senza_progetto') : false}
      top={top.length ? { label: t('cal.simili'), ids: top } : undefined}
      onCreate={(name, parent) => {
        const id = projects.create({ name, parent });
        changed();
        return id;
      }}
      onPick={(id) => {
        if (id && !model.pens.has(id)) setMade(id);
        else {
          onPick(id);
          back();
        }
      }}
      onClose={back}
    />
  );
}
