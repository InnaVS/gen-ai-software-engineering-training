/** Status, priority and category badges. Color is never the only signal: every badge has a text label. */
import { CATEGORIES, PRIORITIES, STATUSES, labelOf } from '../lib/constants';

export function StatusBadge({ status }) {
  return (
    <span className={`badge status-${status}`}>
      <span className="badge-dot" aria-hidden="true" />
      {labelOf(STATUSES, status)}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  return (
    <span className={`badge priority-${priority}`}>
      <span className="priority-bars" aria-hidden="true"><i /><i /><i /></span>
      {labelOf(PRIORITIES, priority)}
    </span>
  );
}

export function CategoryBadge({ category }) {
  return <span className="badge badge-neutral">{labelOf(CATEGORIES, category)}</span>;
}
