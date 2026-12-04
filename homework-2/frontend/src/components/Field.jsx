/**
 * Form field wrapper: label, optional counter, hint and error message, wired
 * to the control through aria-describedby / aria-invalid.
 */
import { cloneElement } from 'react';
import Icon from './Icon';

export default function Field({ id, label, required = false, hint, error, counter, children }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  const control = cloneElement(children, {
    id,
    'aria-invalid': error ? 'true' : undefined,
    'aria-describedby': describedBy,
    'aria-required': required || undefined,
  });

  return (
    <div className={`field${error ? ' has-error' : ''}`}>
      <div className="field-label-row">
        <label htmlFor={id}>
          {label}
          {required ? <span className="req" aria-hidden="true"> *</span> : <span className="optional"> (optional)</span>}
        </label>
        {counter}
      </div>
      {control}
      {hint && <p className="field-hint" id={`${id}-hint`}>{hint}</p>}
      {error && (
        <p className="field-error" id={`${id}-error`}>
          <Icon name="alert" size={14} /> {error}
        </p>
      )}
    </div>
  );
}

export function CharCounter({ value, max, min }) {
  const length = value.trim().length;
  const state = length > max ? 'over' : min && length > 0 && length < min ? 'under' : length > max * 0.9 ? 'near' : '';
  return (
    <span className={`char-counter ${state}`} aria-live="polite">
      {length}/{max}
    </span>
  );
}
