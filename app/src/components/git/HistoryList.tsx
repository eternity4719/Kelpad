// 提交历史:左边分支线,右边提交说明、分支标签、作者和时间。点一条弹出提交详情
import { memo, useMemo } from "react";
import { buildGraph, LANE_COLORS, type GraphRow } from "../../lib/graph";
import { relativeTime, type Commit } from "../../lib/git";
import { t } from "../../lib/i18n";

const ROW = 26;
const LANE = 12;
const PAD = 8;
const x = (lane: number) => PAD + lane * LANE;
const color = (lane: number) => LANE_COLORS[lane % LANE_COLORS.length];

function GraphCell({ row, width }: { row: GraphRow; width: number }) {
  const mid = ROW / 2;
  return (
    <svg className="graph-cell" width={width} height={ROW}>
      {row.top.map((s, i) => (
        <path key={`t${i}`} d={`M${x(s.from)} 0 C${x(s.from)} ${mid / 2} ${x(s.to)} ${mid / 2} ${x(s.to)} ${mid}`} style={{ stroke: color(s.from) }} />
      ))}
      {row.bottom.map((s, i) => (
        <path
          key={`b${i}`}
          d={`M${x(s.from)} ${mid} C${x(s.from)} ${mid + mid / 2} ${x(s.to)} ${mid + mid / 2} ${x(s.to)} ${ROW}`}
          style={{ stroke: color(s.to) }}
        />
      ))}
      {/* 颜色是 CSS 变量(跟主题走),写在 style 里;SVG 的 stroke/fill 属性不认 var() */}
      <circle cx={x(row.lane)} cy={mid} r={4} style={{ fill: color(row.lane) }} />
    </svg>
  );
}

function RefBadge({ name }: { name: string }) {
  const head = name.startsWith("HEAD -> ");
  const label = head ? name.slice(8) : name;
  const kind = label.startsWith("tag: ") ? "tag" : label.includes("/") ? "remote" : "local";
  return <span className={`ref ref-${kind}${head ? " ref-head" : ""}`}>{label.replace(/^tag: /, "")}</span>;
}

/** memo:在提交信息框里打字时 Git 面板每个字都重渲染,几百条历史和分支线不用跟着重画 */
export const HistoryList = memo(function HistoryList({ commits, onOpen }: { commits: Commit[]; onOpen: (hash: string) => void }) {
  const { rows, maxLanes } = useMemo(() => buildGraph(commits), [commits]);
  const width = PAD * 2 + (Math.min(maxLanes, 10) - 1) * LANE;

  if (commits.length === 0) return <div className="panel-empty">{t("还没有提交")}</div>;

  return (
    <div className="history">
      {commits.map((c, i) => (
        <div key={c.hash} className="history-row" onClick={() => onOpen(c.hash)} title={`${c.hash.slice(0, 8)} · ${c.author}`}>
          <GraphCell row={rows[i]} width={width} />
          <div className="history-text">
            {c.refs.length > 0 && (
              <span className="history-refs">
                {c.refs
                  .filter((r) => r !== "HEAD" && !r.endsWith("/HEAD"))
                  .map((r) => (
                    <RefBadge key={r} name={r} />
                  ))}
              </span>
            )}
            <span className="history-subject">{c.subject}</span>
            <span className="history-meta">
              {c.author} · {relativeTime(c.time)}
            </span>
          </div>
        </div>
      ))}
    </div>
  );
});
