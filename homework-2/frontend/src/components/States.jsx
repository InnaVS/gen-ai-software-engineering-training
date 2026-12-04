/** Shared empty / error / loading states. */
import Icon from './Icon';

export function EmptyState({ icon = 'inbox', title, children, actions }) {
  return (
    <div className="empty-state">
      <div className="empty-icon"><Icon name={icon} size={28} /></div>
      <h3>{title}</h3>
      {children && <p className="muted">{children}</p>}
      {actions && <div className="empty-actions">{actions}</div>}
    </div>
  );
}

export function ErrorState({ error, onRetry }) {
  return (
    <div className="callout callout-error" role="alert">
      <Icon name="alert" size={20} />
      <div>
        <p className="callout-title">Something went wrong</p>
        <p>{error?.message || 'Unexpected error'}</p>
      </div>
      {onRetry && (
        <button type="button" className="btn btn-secondary btn-sm" onClick={onRetry}>
          <Icon name="refresh" size={16} /> Retry
        </button>
      )}
    </div>
  );
}

export function Skeleton({ width = '100%', height = 14 }) {
  return <span className="skeleton" style={{ width, height }} aria-hidden="true" />;
}
