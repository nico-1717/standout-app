import { ProjectTree, type ProjectChoice } from './ProjectTree';

/** The project selector in the middle of a page: the same as the sheet (`ProjectSheet`), with a list of a limited height. */
export function ProjectPicker(p: ProjectChoice) {
  return <ProjectTree {...p} maxHeight={340} />;
}
