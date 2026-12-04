/**
 * Ticket detail: description, classification result (with confidence, reasoning,
 * keywords and override state), decision history, metadata, quick status change,
 * auto-classify, edit and delete.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Icon from '../components/Icon';
import { CategoryBadge, PriorityBadge, StatusBadge } from '../components/Badges';
import ConfidenceMeter from '../components/ConfidenceMeter';
import ConfirmDialog from '../components/ConfirmDialog';
import { EmptyState, ErrorState, Skeleton } from '../components/States';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { CATEGORIES, DEVICE_TYPES, PRIORITIES, SOURCES, STATUSES, labelOf } from '../lib/constants';
import { formatDateTime, percent, timeAgo } from '../lib/format';

export default function TicketDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const toast = useToast();

  const [ticket, setTicket] = useState(null);
  const [log, setLog] = useState([]);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(''); // '', 'classify', 'status', 'delete'
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [justClassified, setJustClassified] = useState(false);

  const load = useCallback((signal) => {
    setError(null);
    return Promise.all([api.getTicket(id, signal), api.classificationLog(id, signal)])
      .then(([t, l]) => { setTicket(t); setLog(l); })
      .catch((err) => { if (err.name !== 'AbortError') setError(err); });
  }, [id]);

  useEffect(() => {
    const controller = new AbortController();
    setTicket(null);
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    if (ticket) document.title = `${ticket.subject} · Support Desk`;
    return () => { document.title = 'Support Desk'; };
  }, [ticket]);

  async function handleClassify() {
    setBusy('classify');
    try {
      const result = await api.autoClassify(id);
      await load();
      setJustClassified(true);
      setTimeout(() => setJustClassified(false), 1600);
      toast.success(
        'Ticket classified',
        `${labelOf(CATEGORIES, result.category)} · ${labelOf(PRIORITIES, result.priority)} priority (${percent(result.confidence)} confidence)`,
      );
    } catch (err) {
      toast.error('Classification failed', err.message);
    } finally {
      setBusy('');
    }
  }

  async function handleStatusChange(status) {
    const previous = ticket;
    setTicket({ ...ticket, status }); // optimistic
    setBusy('status');
    try {
      const updated = await api.updateTicket(id, { status });
      setTicket(updated);
      toast.success('Status updated', `Ticket is now “${labelOf(STATUSES, status)}”.`);
    } catch (err) {
      setTicket(previous);
      toast.error('Could not update status', err.message);
    } finally {
      setBusy('');
    }
  }

  async function handleDelete() {
    setBusy('delete');
    try {
      await api.deleteTicket(id);
      toast.success('Ticket deleted', ticket.subject);
      navigate('/tickets', { replace: true });
    } catch (err) {
      toast.error('Could not delete ticket', err.message);
      setBusy('');
      setConfirmOpen(false);
    }
  }

  if (error) {
    return error.status === 404 ? (
      <EmptyState icon="alert" title="Ticket not found"
        actions={<Link className="btn btn-secondary" to="/tickets">Back to tickets</Link>}>
        It may have been deleted, or the link is wrong.
      </EmptyState>
    ) : (
      <ErrorState error={error} onRetry={() => load()} />
    );
  }

  if (!ticket) return <DetailSkeleton />;

  const c = ticket.classification;

  return (
    <>
      <Link to="/tickets" className="back-link"><Icon name="arrowLeft" size={16} />All tickets</Link>

      <div className="page-header detail-header">
        <div className="detail-title">
          <h1>{ticket.subject}</h1>
          <div className="badge-row">
            <StatusBadge status={ticket.status} />
            <PriorityBadge priority={ticket.priority} />
            <CategoryBadge category={ticket.category} />
          </div>
        </div>
        <div className="page-actions">
          <button type="button" className="btn btn-accent" onClick={handleClassify} disabled={!!busy}>
            {busy === 'classify' ? <span className="spinner" aria-hidden="true" /> : <Icon name="sparkles" size={16} />}
            {busy === 'classify' ? 'Classifying…' : 'Auto-classify'}
          </button>
          <Link to={`/tickets/${id}/edit`} className="btn btn-secondary"><Icon name="edit" size={16} />Edit</Link>
          <button type="button" className="btn btn-secondary btn-danger-text" onClick={() => setConfirmOpen(true)} disabled={!!busy}>
            <Icon name="trash" size={16} />Delete
          </button>
        </div>
      </div>

      <div className="detail-grid">
        <div className="detail-main">
          <section className="card" aria-labelledby="desc-h">
            <h2 id="desc-h" className="card-title">Description</h2>
            <p className="description">{ticket.description}</p>
            {ticket.tags.length > 0 && (
              <ul className="chip-list" aria-label="Tags">
                {ticket.tags.map((tag) => <li key={tag} className="chip">#{tag}</li>)}
              </ul>
            )}
          </section>

          <section className={`card classification-card${justClassified ? ' flash' : ''}`} aria-labelledby="cls-h" aria-live="polite">
            <div className="card-title-row">
              <h2 id="cls-h" className="card-title"><Icon name="sparkles" size={18} />Classification</h2>
              {c && <span className="muted small">Classified {timeAgo(c.classified_at)}</span>}
            </div>
            {!c ? (
              <EmptyState icon="sparkles" title="Not classified yet"
                actions={(
                  <button type="button" className="btn btn-accent" onClick={handleClassify} disabled={!!busy}>
                    <Icon name="sparkles" size={16} />Run auto-classification
                  </button>
                )}>
                Suggest a category and priority from the ticket text.
              </EmptyState>
            ) : (
              <div className="classification">
                {c.overridden && (
                  <div className="callout callout-warning">
                    <Icon name="info" size={18} />
                    <p>
                      Manually overridden: <strong>{c.overridden_fields.join(' and ')}</strong>.
                      The values below are the classifier’s original suggestion.
                    </p>
                  </div>
                )}
                <div className="classification-result">
                  <div>
                    <span className="kv-label">Suggested category</span>
                    <CategoryBadge category={c.category} />
                  </div>
                  <div>
                    <span className="kv-label">Suggested priority</span>
                    <PriorityBadge priority={c.priority} />
                  </div>
                </div>
                <ConfidenceMeter value={c.confidence} label="Overall confidence" />
                <div className="sub-meters">
                  <ConfidenceMeter value={c.category_confidence} label="Category" />
                  <ConfidenceMeter value={c.priority_confidence} label="Priority" />
                </div>
                <div>
                  <span className="kv-label">Reasoning</span>
                  <p>{c.reasoning}</p>
                </div>
                <div>
                  <span className="kv-label">Keywords found</span>
                  {c.keywords_found.length ? (
                    <ul className="chip-list" aria-label="Keywords found">
                      {c.keywords_found.map((k) => <li key={k} className="chip chip-accent">{k}</li>)}
                    </ul>
                  ) : <p className="muted">None</p>}
                </div>
              </div>
            )}
          </section>

          {log.length > 0 && (
            <section className="card" aria-labelledby="hist-h">
              <h2 id="hist-h" className="card-title"><Icon name="clock" size={18} />Decision history</h2>
              <ol className="timeline">
                {[...log].reverse().map((entry) => (
                  <li key={entry.timestamp + entry.action}>
                    <span className={`timeline-dot ${entry.action}`} aria-hidden="true" />
                    <div>
                      <p>
                        {entry.action === 'auto_classify' ? (
                          <>Auto-classified as <strong>{labelOf(CATEGORIES, entry.category)}</strong> / <strong>{labelOf(PRIORITIES, entry.priority)}</strong> ({percent(entry.confidence)})
                            <span className="muted"> · {entry.trigger === 'on_create' ? 'on creation' : 'on request'}</span></>
                        ) : (
                          <>Manual override of <strong>{entry.fields.join(', ')}</strong>: {entry.fields.map((f) => `${entry.previous[f]} → ${entry.new[f]}`).join(', ')}</>
                        )}
                      </p>
                      <time className="muted small" dateTime={entry.timestamp}>{formatDateTime(entry.timestamp)}</time>
                    </div>
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>

        <aside className="detail-side">
          <section className="card" aria-labelledby="details-h">
            <h2 id="details-h" className="card-title">Details</h2>
            <div className="field">
              <label htmlFor="quick-status">Status</label>
              <select id="quick-status" value={ticket.status} disabled={busy === 'status'}
                onChange={(e) => handleStatusChange(e.target.value)}>
                {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
              </select>
            </div>
            <dl className="kv">
              <dt>Assignee</dt><dd>{ticket.assigned_to || <span className="muted">Unassigned</span>}</dd>
              <dt>Created</dt><dd><time dateTime={ticket.created_at}>{formatDateTime(ticket.created_at)}</time></dd>
              <dt>Updated</dt><dd><time dateTime={ticket.updated_at}>{formatDateTime(ticket.updated_at)}</time></dd>
              <dt>Resolved</dt><dd>{ticket.resolved_at ? formatDateTime(ticket.resolved_at) : <span className="muted">—</span>}</dd>
            </dl>
          </section>

          <section className="card" aria-labelledby="customer-h">
            <h2 id="customer-h" className="card-title"><Icon name="user" size={18} />Customer</h2>
            <dl className="kv">
              <dt>Name</dt><dd>{ticket.customer_name}</dd>
              <dt>Email</dt><dd><a href={`mailto:${ticket.customer_email}`}>{ticket.customer_email}</a></dd>
              <dt>Customer ID</dt><dd><code>{ticket.customer_id}</code></dd>
            </dl>
          </section>

          <section className="card" aria-labelledby="meta-h">
            <h2 id="meta-h" className="card-title">Metadata</h2>
            <dl className="kv">
              <dt>Source</dt><dd>{labelOf(SOURCES, ticket.metadata.source)}</dd>
              <dt>Browser</dt><dd>{ticket.metadata.browser || <span className="muted">—</span>}</dd>
              <dt>Device</dt><dd>{ticket.metadata.device_type ? labelOf(DEVICE_TYPES, ticket.metadata.device_type) : <span className="muted">—</span>}</dd>
              <dt>Ticket ID</dt><dd><code className="truncate" title={ticket.id}>{ticket.id}</code></dd>
            </dl>
          </section>
        </aside>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Delete this ticket?"
        message={`“${ticket.subject}” will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete ticket"
        danger
        busy={busy === 'delete'}
        onConfirm={handleDelete}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}

function DetailSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading ticket">
      <Skeleton width="90px" />
      <div className="page-header"><Skeleton width="55%" height={30} /></div>
      <div className="detail-grid">
        <div className="detail-main">
          <div className="card"><Skeleton width="30%" /><Skeleton /><Skeleton width="80%" /></div>
          <div className="card"><Skeleton width="30%" /><Skeleton height={40} /></div>
        </div>
        <div className="detail-side"><div className="card"><Skeleton /><Skeleton width="70%" /></div></div>
      </div>
    </div>
  );
}
