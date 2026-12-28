/**
 * The thread that joins the sub-projects to their father, without any screen: for every row, which vertical lines pass next to it.
 * The rows come as a flat list with their depth.
 */

/** A vertical line in the column of one depth: `through` = it goes on below this row. */
export interface ThreadLine {
  /** the depth of the father the line comes from */
  level: number;
  /** the row of that father */
  father: number;
  through: boolean;
}

/**
 * The lines next to every row. The last one (level = depth - 1) is the elbow into the row itself. `tail` = every open branch ends
 * with its own «Add to…» line, so a line always goes on until there.
 */
export function threadOf(depths: number[], tail: boolean): ThreadLine[][] {
  const fathers: number[] = [];
  return depths.map((depth, i) => {
    fathers.length = depth;
    fathers[depth] = i;
    return Array.from({ length: depth }, (_, level) => {
      let through = tail;
      for (let k = i + 1; !through && k < depths.length && depths[k]! > level; k++)
        if (depths[k] === level + 1) through = true;
      return { level, father: fathers[level]!, through };
    }).filter((l) => l.level === depth - 1 || l.through);
  });
}

/** The last rows of the first-level branches: a thin line comes after them. */
export const branchEnds = (depths: number[]): Set<number> =>
  new Set(depths.flatMap((_, i) => (i === depths.length - 1 || depths[i + 1] === 0 ? [i] : [])));
