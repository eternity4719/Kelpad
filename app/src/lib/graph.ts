// 提交历史的分支线:按拓扑顺序给每个提交分一条「车道」,算出每一行要画的线段
import type { Commit } from "./git";

export type GraphRow = {
  lane: number;
  /** 这一行上半截:从上一行的第 from 道接到本行第 to 道(to = 节点所在道时是汇入节点) */
  top: { from: number; to: number }[];
  /** 下半截:从本行第 from 道接到下一行第 to 道 */
  bottom: { from: number; to: number }[];
  width: number;
};

/** 分支线各道的颜色,跟着主题走(lib/themes.ts 写的 --lane-0 … --lane-7;主线是主题色) */
export const LANE_COLORS = Array.from({ length: 8 }, (_, i) => `var(--lane-${i})`);

export function buildGraph(commits: Commit[]): { rows: GraphRow[]; maxLanes: number } {
  let lanes: (string | null)[] = [];
  let maxLanes = 1;
  const rows: GraphRow[] = [];

  for (const c of commits) {
    let lane = lanes.indexOf(c.hash);
    // 没人等着的提交是分支顶端,上面不画线
    const isTip = lane < 0;
    if (lane < 0) {
      lane = lanes.indexOf(null);
      if (lane < 0) lane = lanes.length;
      lanes[lane] = c.hash;
    }
    const before = lanes.slice();

    // 上半截:等着这个提交的道都汇到节点,其余直着往下
    const top: GraphRow["top"] = [];
    before.forEach((h, i) => {
      if (h === null || (isTip && i === lane)) return;
      top.push({ from: i, to: h === c.hash ? lane : i });
    });

    // 本行之后:节点那道换成第一个父提交,其余父提交找已有的道或者新开一道
    const after = before.map((h) => (h === c.hash ? null : h));
    const parentLanes: number[] = [];
    c.parents.forEach((p, idx) => {
      const existing = after.indexOf(p);
      if (existing >= 0) {
        parentLanes.push(existing);
        return;
      }
      let slot = idx === 0 ? lane : after.indexOf(null);
      if (slot < 0) slot = after.length;
      if (after[slot] != null && slot === lane) slot = after.length;
      after[slot] = p;
      parentLanes.push(slot);
    });

    const bottom: GraphRow["bottom"] = [];
    after.forEach((h, i) => {
      if (h === null) return;
      // 节点自己连出去的线单独画
      if (parentLanes.includes(i) && before[i] !== h) return;
      bottom.push({ from: i, to: i });
    });
    for (const pl of parentLanes) bottom.push({ from: lane, to: pl });

    // 末尾的空道收掉
    while (after.length && after[after.length - 1] === null) after.pop();
    lanes = after;
    const width = Math.max(before.length, after.length, lane + 1);
    maxLanes = Math.max(maxLanes, width);
    rows.push({ lane, top, bottom, width });
  }
  return { rows, maxLanes };
}
