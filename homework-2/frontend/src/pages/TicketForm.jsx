/**
 * Create / edit ticket form.
 * - Errors show after a field is blurred or on submit (not while first typing).
 * - On a failed submit, focus moves to the first invalid field.
 * - Server-side validation errors are mapped back onto the matching fields.
 * - On create, "auto-classify" lets the classifier pick category and priority.
 */
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import Field, { CharCounter } from '../components/Field';
import Icon from '../components/Icon';
import { ErrorState, Skeleton } from '../components/States';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { CATEGORIES, DEVICE_TYPES, PRIORITIES, SOURCES, STATUSES, labelOf } from '../lib/constants';
import {
  EMPTY_FORM, LIMITS, fromTicket, serverErrorsToFields, toPayload, validateTicketForm,
} from '../lib/validation';

const FIELD_ORDER = ['customer_name', 'customer_email', 'customer_id', 'subject', 'description',
  'category', 'priority', 'status', 'assigned_to', 'tags', 'source', 'browser', 'device_type'];

export default function TicketForm() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const formRef = useRef(null);

  const [values, setValues] = useState(EMPTY_FORM);
  const [original, setOriginal] = useState(null);
  const [touched, setTouched] = useState({});
  const [submitted, setSubmitted] = useState(false);
  const [serverErrors, setServerErrors] = useState({});
  const [autoClassify, setAutoClassify] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    document.title = `${isEdit ? 'Edit ticket' : 'New ticket'} · Support Desk`;
    if (!isEdit) return undefined;
    const controller = new AbortController();
    api.getTicket(id, controller.signal)
      .then((t) => { setOriginal(t); setValues(fromTicket(t)); })
      .catch((err) => { if (err.name !== 'AbortError') setLoadError(err); });
    return () => { controller.abort(); document.title = 'Support Desk'; };
  }, [id, isEdit]);

  const clientErrors = validateTicketForm(values);
  const visibleError = (field) => serverErrors[field] || ((touched[field] || submitted) ? clientErrors[field] : undefined);

  const set = (field) => (e) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    if (serverErrors[field]) setServerErrors(({ [field]: _removed, ...rest }) => rest);
  };
  const blur = (field) => () => setTouched((t) => ({ ...t, [field]: true }));
  const bind = (field) => ({ name: field, value: values[field], onChange: set(field), onBlur: blur(field) });

  function focusFirstError(errors) {
    const first = FIELD_ORDER.find((f) => errors[f]);
    if (first) formRef.current?.querySelector(`[name="${first}"]`)?.focus();
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setSubmitted(true);
    if (Object.keys(clientErrors).length) {
      focusFirstError(clientErrors);
      return;
    }

    setSaving(true);
    try {
      let saved;
      if (isEdit) {
        saved = await api.updateTicket(id, toPayload(values));
        const overridden = original.classification
          && (values.category !== original.category || values.priority !== original.priority);
        toast.success('Ticket updated', overridden ? 'Your category/priority change is recorded as a manual override.' : undefined);
      } else {
        saved = await api.createTicket(toPayload(values, { includeClassification: !autoClassify }), { autoClassify });
        toast.success('Ticket created', autoClassify
          ? `Classified as ${labelOf(CATEGORIES, saved.category)} · ${labelOf(PRIORITIES, saved.priority)} priority.`
          : undefined);
      }
      navigate(`/tickets/${saved.id}`);
    } catch (err) {
      const fieldErrors = serverErrorsToFields(err.details);
      setServerErrors(fieldErrors);
      focusFirstError(fieldErrors);
      toast.error(isEdit ? 'Could not save changes' : 'Could not create ticket', err.message);
    } finally {
      setSaving(false);
    }
  }

  if (loadError) return <ErrorState error={loadError} />;
  if (isEdit && !original) {
    return <div className="card form-card" aria-busy="true"><Skeleton width="40%" height={28} /><Skeleton /><Skeleton /></div>;
  }

  const errorCount = submitted ? Object.keys({ ...clientErrors, ...serverErrors }).length : 0;
  const cancelTo = isEdit ? `/tickets/${id}` : '/tickets';

  return (
    <>
      <Link to={cancelTo} className="back-link"><Icon name="arrowLeft" size={16} />{isEdit ? 'Back to ticket' : 'All tickets'}</Link>
      <div className="page-header">
        <div>
          <h1>{isEdit ? 'Edit ticket' : 'New ticket'}</h1>
          <p className="muted">Fields marked <span className="req">*</span> are required.</p>
        </div>
      </div>

      <form ref={formRef} className="card form-card" onSubmit={handleSubmit} noValidate>
        {errorCount > 0 && (
          <div className="callout callout-error" role="alert">
            <Icon name="alert" size={20} />
            <p>Please fix {errorCount} {errorCount === 1 ? 'field' : 'fields'} before saving.</p>
          </div>
        )}

        <fieldset>
          <legend>Customer</legend>
          <div className="form-grid">
            <Field id="customer_name" label="Name" required error={visibleError('customer_name')}>
              <input type="text" autoComplete="name" {...bind('customer_name')} />
            </Field>
            <Field id="customer_email" label="Email" required error={visibleError('customer_email')}>
              <input type="email" autoComplete="email" inputMode="email" placeholder="name@example.com" {...bind('customer_email')} />
            </Field>
            <Field id="customer_id" label="Customer ID" required error={visibleError('customer_id')} hint="e.g. CUST-1042">
              <input type="text" autoComplete="off" spellCheck={false} {...bind('customer_id')} />
            </Field>
          </div>
        </fieldset>

        <fieldset>
          <legend>Request</legend>
          <Field id="subject" label="Subject" required error={visibleError('subject')}
            counter={<CharCounter value={values.subject} max={LIMITS.subject.max} />}>
            <input type="text" maxLength={LIMITS.subject.max + 50} placeholder="Short summary of the problem" {...bind('subject')} />
          </Field>
          <Field id="description" label="Description" required error={visibleError('description')}
            hint={`At least ${LIMITS.description.min} characters. Include steps to reproduce for bugs.`}
            counter={<CharCounter value={values.description} max={LIMITS.description.max} min={LIMITS.description.min} />}>
            <textarea rows={6} {...bind('description')} />
          </Field>
          <Field id="tags" label="Tags" hint="Separate tags with commas, e.g. vip, mobile." error={visibleError('tags')}>
            <input type="text" autoComplete="off" {...bind('tags')} />
          </Field>
        </fieldset>

        <fieldset>
          <legend>Triage</legend>
          {!isEdit && (
            <label className="toggle">
              <input type="checkbox" checked={autoClassify} onChange={(e) => setAutoClassify(e.target.checked)} />
              <span className="toggle-track" aria-hidden="true"><span className="toggle-thumb" /></span>
              <span>
                <strong>Auto-classify on save</strong>
                <span className="muted block">Category and priority are detected from the subject and description.</span>
              </span>
            </label>
          )}
          {isEdit && original.classification && (
            <p className="field-hint">
              <Icon name="info" size={14} /> Changing category or priority is recorded as a manual override of the auto-classification.
            </p>
          )}
          <div className="form-grid">
            <Field id="category" label="Category" required error={visibleError('category')}
              hint={!isEdit && autoClassify ? 'Set automatically' : undefined}>
              <select disabled={!isEdit && autoClassify} {...bind('category')}>
                {CATEGORIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
            <Field id="priority" label="Priority" required error={visibleError('priority')}
              hint={!isEdit && autoClassify ? 'Set automatically' : undefined}>
              <select disabled={!isEdit && autoClassify} {...bind('priority')}>
                {PRIORITIES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
            <Field id="status" label="Status" required error={visibleError('status')}>
              <select {...bind('status')}>
                {STATUSES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
            <Field id="assigned_to" label="Assignee" error={visibleError('assigned_to')}>
              <input type="text" placeholder="e.g. agent.alice" autoComplete="off" {...bind('assigned_to')} />
            </Field>
          </div>
        </fieldset>

        <fieldset>
          <legend>Metadata</legend>
          <div className="form-grid">
            <Field id="source" label="Source" required error={visibleError('source')}>
              <select {...bind('source')}>
                {SOURCES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
            <Field id="device_type" label="Device" error={visibleError('device_type')}>
              <select {...bind('device_type')}>
                <option value="">Not specified</option>
                {DEVICE_TYPES.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </Field>
            <Field id="browser" label="Browser" error={visibleError('browser')}>
              <input type="text" placeholder="e.g. Chrome 131" autoComplete="off" {...bind('browser')} />
            </Field>
          </div>
        </fieldset>

        <div className="form-actions">
          <Link to={cancelTo} className="btn btn-secondary">Cancel</Link>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving && <span className="spinner" aria-hidden="true" />}
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create ticket'}
          </button>
        </div>
      </form>
    </>
  );
}
