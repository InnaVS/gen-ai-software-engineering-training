import { percent } from '../lib/format';

/** Confidence 0..1 as a labelled progress meter with a plain-language band. */
export default function ConfidenceMeter({ value, label = 'Confidence' }) {
  const band = value >= 0.75 ? 'high' : value >= 0.5 ? 'medium' : 'low';
  const bandText = { high: 'High confidence', medium: 'Moderate confidence', low: 'Low confidence' }[band];
  return (
    <div className={`meter meter-${band}`}>
      <div className="meter-head">
        <span className="meter-label">{label}</span>
        <span className="meter-value">{percent(value)} <span className="muted">· {bandText}</span></span>
      </div>
      <div
        className="meter-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value * 100)}
        aria-valuetext={`${percent(value)}, ${bandText}`}
      >
        <div className="meter-fill" style={{ width: percent(value) }} />
      </div>
    </div>
  );
}
