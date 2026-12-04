/**
 * Ticket list: summary stats (also quick filters), filter bar, sortable,
 * paginated table that collapses into cards on small screens.
 * Filters live in the URL so a filtered view can be bookmarked or shared,
 * and they are applied server-side through GET /tickets query params.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import Icon from '../components/Icon';
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/Badges';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import { api } from '../lib/api';
import { CATEGORIES, OPEN_STATUSES, PRIORITIES, PRIORITY_RANK, STATUSES } from '../lib/constants';
import { formatDateTime, timeAgo } from '../lib/format';

const PAGE_SIZE = 15;
const FILTER_KEYS = ['category', 'priority', 'status', 'search'];
const SORTS = {
  newest: { label: 'Newest first', fn: (a, b) => b.created_at.localeCompare(a.created_at) },
  oldest: { label: 'Oldest first', fn: (a, b) => a.created_at.localeCompare(b.created_at) },
  priority: {
    label: 'Priority',
    fn: (a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || b.created_at.localeCompare(a.created_at),
  },
  updated: { label: 'Recently updated', fn: (a, b) => b.updated_at.localeCompare(a.updated_at) },
};

function useTickets(filters) {
  const [state, setState] = useState({ loading: true, error: null, tickets: [] });
  const [reloadKey, setReloadKey] = useState(0);
  const key = JSON.stringify(filters);

  useEffect(() => {
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    api.listTickets(JSON.parse(key), controller.signal)
      .then((tickets) => setState({ loading: false, error: null, tickets }))
      .catch((error) => {
        if (error.name !== 'AbortError') setState({ loading: false, error, tickets: [] });
      });
    return () => controller.abort();
  }, [key, reloadKey]);

  const reload = useCallback(() => setReloadKey((k) => k + 1), []);
  return { ...state, reload };
}

function StatCard({ label, value, tone, active, onClick, loading }) {
  return (
    <button type="button" className={`stat-card tone-${tone}${active ? ' active' : ''}`} onClick={onClick} aria-pressed={active}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{loading ? <Skeleton width="2.5rem" height={28} /> : value}</span>
    </button>
  );
}

export default function TicketList() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) || '']));
  const sort = SORTS[params.get('sort')] ? params.get('sort') : 'newest';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const [searchInput, setSearchInput] = useState(filters.search);
  const list = useTickets(filters);
  const all = useTickets({}); // unfiltered, for the summary cards

  const updateParams = useCallback((changes) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      Object.entries(changes).forEach(([k, v]) => (v ? next.set(k, v) : next.delete(k)));
      if (!('page' in changes)) next.delete('page');
      return next;
    }, { replace: true });
  }, [setParams]);

  // Debounce search typing into the URL (and thus the API call).
  useEffect(() => {
    if (searchInput === filters.search) return undefined;
    const timer = setTimeout(() => updateParams({ search: searchInput.trim() }), 300);
    return () => clearTimeout(timer);
  }, [searchInput, filters.search, updateParams]);

  const activeFilterCount = FILTER_KEYS.filter((k) => filters[k]).length;
  const clearFilters = () => {
    setSearchInput('');
    updateParams({ category: '', priority: '', status: '', search: '' });
  };

  const stats = useMemo(() => {
    const t = all.tickets;
    return {
      total: t.length,
      new: t.filter((x) => x.status === 'new').length,
      urgent: t.filter((x) => x.priority === 'urgent' && OPEN_STATUSES.includes(x.status)).length,
      resolved: t.filter((x) => x.status === 'resolved' || x.status === 'closed').length,
    };
  }, [all.tickets]);

  const sorted = useMemo(() => [...list.tickets].sort(SORTS[sort].fn), [list.tickets, sort]);
  const pageCount = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const toggle = (key, value) => updateParams({ [key]: filters[key] === value ? '' : value });

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Tickets</h1>
          <p className="muted">Track, triage and resolve customer requests.</p>
        </div>
        <div className="page-actions">
          <Link to="/import" className="btn btn-secondary"><Icon name="upload" size={16} />Import</Link>
          <Link to="/tickets/new" className="btn btn-primary"><Icon name="plus" size={16} />New ticket</Link>
        </div>
      </div>

      <section className="stats" aria-label="Summary">
        <StatCard label="All tickets" value={stats.total} tone="neutral" loading={all.loading}
          active={activeFilterCount === 0} onClick={clearFilters} />
        <StatCard label="New" value={stats.new} tone="info" loading={all.loading}
          active={filters.status === 'new'} onClick={() => toggle('status', 'new')} />
        <StatCard label="Urgent & open" value={stats.urgent} tone="danger" loading={all.loading}
          active={filters.priority === 'urgent'} onClick={() => toggle('priority', 'urgent')} />
        <StatCard label="Resolved" value={stats.resolved} tone="success" loading={all.loading}
          active={filters.status === 'resolved'} onClick={() => toggle('status', 'resolved')} />
      </section>

      <section className="card">
        <form className="filter-bar" role="search" aria-label="Filter tickets" onSubmit={(e) => e.preventDefault()}>
          <div className="search-input">
            <Icon name="search" size={16} />
            <label htmlFor="search" className="sr-only">Search tickets</label>
            <input id="search" type="search" placeholder="Search subject, description or customer…"
              value={searchInput} onChange={(e) => setSearchInput(e.target.value)} />
          </div>
          <FilterSelect id="f-category" label="Category" allLabel="All categories" value={filters.category} options={CATEGORIES}
            onChange={(v) => updateParams({ category: v })} />
          <FilterSelect id="f-priority" label="Priority" allLabel="All priorities" value={filters.priority} options={PRIORITIES}
            onChange={(v) => updateParams({ priority: v })} />
          <FilterSelect id="f-status" label="Status" allLabel="All statuses" value={filters.status} options={STATUSES}
            onChange={(v) => updateParams({ status: v })} />
          <div className="select-wrap">
            <label htmlFor="f-sort" className="sr-only">Sort by</label>
            <select id="f-sort" value={sort} onChange={(e) => updateParams({ sort: e.target.value === 'newest' ? '' : e.target.value })}>
              {Object.entries(SORTS).map(([value, s]) => <option key={value} value={value}>Sort: {s.label}</option>)}
            </select>
          </div>
          {activeFilterCount > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearFilters}>
              <Icon name="x" size={14} />Clear filters ({activeFilterCount})
            </button>
          )}
        </form>

        <div className="results-meta" aria-live="polite">
          {!list.loading && !list.error && (
            <span>{sorted.length} {sorted.length === 1 ? 'ticket' : 'tickets'}{activeFilterCount ? ' match your filters' : ''}</span>
          )}
        </div>

        {list.error ? (
          <ErrorState error={list.error} onRetry={() => { list.reload(); all.reload(); }} />
        ) : list.loading && list.tickets.length === 0 ? (
          <TableSkeleton />
        ) : sorted.length === 0 ? (
          activeFilterCount ? (
            <EmptyState icon="filter" title="No tickets match these filters"
              actions={<button type="button" className="btn btn-secondary" onClick={clearFilters}>Clear filters</button>}>
              Try removing a filter or searching for something else.
            </EmptyState>
          ) : (
            <EmptyState title="No tickets yet" actions={(
              <>
                <Link to="/tickets/new" className="btn btn-primary"><Icon name="plus" size={16} />Create ticket</Link>
                <Link to="/import" className="btn btn-secondary"><Icon name="upload" size={16} />Import file</Link>
              </>
            )}>
              Create your first ticket or import tickets from a CSV, JSON or XML file.
            </EmptyState>
          )
        ) : (
          <>
            <div className={`table-wrap${list.loading ? ' is-refreshing' : ''}`}>
              <table className="ticket-table">
                <thead>
                  <tr>
                    <th scope="col">Ticket</th>
                    <th scope="col">Category</th>
                    <th scope="col">Priority</th>
                    <th scope="col">Status</th>
                    <th scope="col">Assignee</th>
                    <th scope="col">Created</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((t) => (
                    <tr key={t.id} onClick={() => navigate(`/tickets/${t.id}`)}>
                      <td data-label="Ticket" className="cell-main">
                        <Link to={`/tickets/${t.id}`} className="ticket-link" onClick={(e) => e.stopPropagation()}>{t.subject}</Link>
                        <span className="cell-sub">{t.customer_name} · {t.customer_email}</span>
                      </td>
                      <td data-label="Category"><CategoryBadge category={t.category} /></td>
                      <td data-label="Priority"><PriorityBadge priority={t.priority} /></td>
                      <td data-label="Status"><StatusBadge status={t.status} /></td>
                      <td data-label="Assignee">{t.assigned_to || <span className="muted">Unassigned</span>}</td>
                      <td data-label="Created"><time dateTime={t.created_at} title={formatDateTime(t.created_at)}>{timeAgo(t.created_at)}</time></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && (
              <nav className="pagination" aria-label="Pagination">
                <button type="button" className="btn btn-secondary btn-sm" disabled={currentPage === 1}
                  onClick={() => updateParams({ page: String(currentPage - 1) })}>
                  <Icon name="chevronLeft" size={16} />Previous
                </button>
                <span className="muted">Page {currentPage} of {pageCount}</span>
                <button type="button" className="btn btn-secondary btn-sm" disabled={currentPage === pageCount}
                  onClick={() => updateParams({ page: String(currentPage + 1) })}>
                  Next<Icon name="chevronRight" size={16} />
                </button>
              </nav>
            )}
          </>
        )}
      </section>
    </>
  );
}

function FilterSelect({ id, label, allLabel, value, options, onChange }) {
  return (
    <div className={`select-wrap${value ? ' is-active' : ''}`}>
      <label htmlFor={id} className="sr-only">{label}</label>
      <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{allLabel}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="table-skeleton" aria-busy="true" aria-label="Loading tickets">
      {Array.from({ length: 6 }, (_, i) => (
        <div key={i} className="skeleton-row">
          <div><Skeleton width="60%" /><Skeleton width="40%" height={12} /></div>
          <Skeleton width="80px" height={22} />
          <Skeleton width="70px" height={22} />
          <Skeleton width="90px" height={22} />
        </div>
      ))}
    </div>
  );
}
