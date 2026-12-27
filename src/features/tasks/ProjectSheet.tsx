import { useTranslation } from 'react-i18next';

import { ProjectSheet } from '@/features/projects/ProjectSheet';
import type { ProjectChoice } from '@/features/projects/ProjectTree';

/** «Link to a project» of the tasks (the project_id field of the website's tasks). */
export function TaskProjectSheet(p: ProjectChoice & { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  return <ProjectSheet {...p} title={t('todo.collega_progetto')} testID="task-project-sheet" />;
}
