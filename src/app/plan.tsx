import { Redirect, useLocalSearchParams } from 'expo-router';

/**
 * The old address of the plan's page: the calendar is now in the Projects page (the first page's, or the one of a project). Who
 * still has the old link gets to the same place.
 */
export default function PlanRedirect() {
  const { project } = useLocalSearchParams<{ project?: string }>();
  return (
    <Redirect
      href={{
        pathname: '/projects',
        params:
          typeof project === 'string' && project ? { id: project, pp: 'cal' } : { view: 'cal' },
      }}
    />
  );
}
