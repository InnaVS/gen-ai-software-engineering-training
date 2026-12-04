/**
 * Bulk import: drag-and-drop (or browse) a CSV/JSON/XML file, optionally
 * auto-classify, then see the summary and per-record errors.
 */
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from '../components/Icon';
import { useToast } from '../components/Toast';
import { api } from '../lib/api';
import { formatBytes } from '../lib/format';

const ACCEPTED = ['csv', 'json', 'xml'];
const MAX_BYTES = 5 * 1024 * 1024;

function checkFile(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (!ACCEPTED.includes(ext)) return `“${file.name}” is not supported. Choose a .csv, .json or .xml file.`;
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > MAX_BYTES) return `“${file.name}” is ${formatBytes(file.size)}; the limit is 5 MB.`;
  return null;
}

export default function ImportPage() {
  const toast = useToast();
  const inputRef = useRef(null);
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [autoClassify, setAutoClassify] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [result, setResult] = useState(null);

  useEffect(() => {
    document.title = 'Import tickets · Support Desk';
    return () => { document.title = 'Support Desk'; };
  }, []);

  function pick(selected) {
    if (!selected) return;
    const problem = checkFile(selected);
    setFileError(problem || '');
    setFile(problem ? null : selected);
    setResult(null);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    pick(e.dataTransfer.files?.[0]);
  }

  async function handleImport() {
    setUploading(true);
    setResult(null);
    try {
      const summary = await api.importFile(file, { autoClassify });
      setResult(summary);
      if (summary.failed === 0) toast.success('Import complete', `${summary.successful} tickets imported.`);
      else if (summary.successful > 0) toast.info('Import finished with errors', `${summary.successful} imported, ${summary.failed} failed.`);
      else toast.error('Nothing imported', `All ${summary.total} records failed validation.`);
    } catch (err) {
      toast.error('Import failed', err.message);
      setFileError(err.message);
    } finally {
      setUploading(false);
    }
  }

  function reset() {
    setFile(null);
    setResult(null);
    setFileError('');
    if (inputRef.current) inputRef.current.value = '';
  }

  const successRatio = result && result.total ? result.successful / result.total : 0;

  return (
    <>
      <div className="page-header">
        <div>
          <h1>Import tickets</h1>
          <p className="muted">Upload a CSV, JSON or XML file. Valid records are imported, and every invalid one is reported.</p>
        </div>
      </div>

      <div className="import-grid">
        <section className="card">
          <div
            className={`dropzone${dragging ? ' dragging' : ''}${fileError ? ' has-error' : ''}`}
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <span className="dropzone-icon"><Icon name="upload" size={28} /></span>
            <p className="dropzone-title">Drag and drop a file here</p>
            <p className="muted">or</p>
            <label className="btn btn-secondary" htmlFor="import-file">Browse files</label>
            <input
              ref={inputRef}
              id="import-file"
              className="sr-only"
              type="file"
              accept=".csv,.json,.xml,text/csv,application/json,application/xml,text/xml"
              aria-describedby="file-help file-error"
              onChange={(e) => pick(e.target.files?.[0])}
            />
            <p id="file-help" className="muted small">CSV, JSON or XML · up to 5 MB</p>
          </div>

          {fileError && (
            <p id="file-error" className="field-error" role="alert"><Icon name="alert" size={14} /> {fileError}</p>
          )}

          {file && (
            <div className="file-pill">
              <Icon name="file" size={20} />
              <div>
                <p className="file-name">{file.name}</p>
                <p className="muted small">{formatBytes(file.size)}</p>
              </div>
              <button type="button" className="icon-btn" onClick={reset} aria-label={`Remove ${file.name}`} disabled={uploading}>
                <Icon name="x" size={16} />
              </button>
            </div>
          )}

          <label className="toggle">
            <input type="checkbox" checked={autoClassify} onChange={(e) => setAutoClassify(e.target.checked)} />
            <span className="toggle-track" aria-hidden="true"><span className="toggle-thumb" /></span>
            <span>
              <strong>Auto-classify imported tickets</strong>
              <span className="muted block">Sets category and priority from each ticket’s text.</span>
            </span>
          </label>

          <div className="form-actions">
            <button type="button" className="btn btn-primary" disabled={!file || uploading} onClick={handleImport}>
              {uploading ? <span className="spinner" aria-hidden="true" /> : <Icon name="upload" size={16} />}
              {uploading ? 'Importing…' : 'Import tickets'}
            </button>
          </div>
        </section>

        <aside className="card format-help" aria-labelledby="formats-h">
          <h2 id="formats-h" className="card-title"><Icon name="info" size={18} />File formats</h2>
          <dl className="kv kv-stacked">
            <dt>CSV</dt>
            <dd>Header row with <code>customer_id</code>, <code>customer_email</code>, <code>customer_name</code>, <code>subject</code>, <code>description</code>, plus optional <code>category</code>, <code>priority</code>, <code>status</code>, <code>tags</code> (separated by <code>;</code>), <code>source</code>, <code>browser</code>, <code>device_type</code>.</dd>
            <dt>JSON</dt>
            <dd>An array of ticket objects, or <code>{'{ "tickets": [...] }'}</code>.</dd>
            <dt>XML</dt>
            <dd><code>{'<tickets><ticket>…</ticket></tickets>'}</code>, with nested <code>{'<tags><tag>'}</code> and <code>{'<metadata>'}</code>.</dd>
          </dl>
          <p className="muted small">Sample files are in <code>backend/tests/fixtures/</code>.</p>
        </aside>
      </div>

      {result && (
        <section className="card import-result" aria-labelledby="result-h" aria-live="polite">
          <div className="card-title-row">
            <h2 id="result-h" className="card-title">Import summary</h2>
            <span className="badge badge-neutral">{result.format.toUpperCase()}</span>
          </div>
          <div className="result-stats">
            <div className="result-stat"><span className="stat-label">Total records</span><span className="stat-value">{result.total}</span></div>
            <div className="result-stat tone-success"><span className="stat-label">Imported</span><span className="stat-value">{result.successful}</span></div>
            <div className="result-stat tone-danger"><span className="stat-label">Failed</span><span className="stat-value">{result.failed}</span></div>
          </div>
          <div className="progress" role="img" aria-label={`${result.successful} of ${result.total} records imported`}>
            <div className="progress-ok" style={{ width: `${successRatio * 100}%` }} />
            <div className="progress-fail" style={{ width: `${(1 - successRatio) * 100}%` }} />
          </div>

          {result.errors.length > 0 && (
            <>
              <h3 className="section-subtitle">Records with errors</h3>
              <div className="table-wrap">
                <table className="error-table">
                  <thead>
                    <tr><th scope="col">Record</th><th scope="col">Field</th><th scope="col">Problem</th></tr>
                  </thead>
                  <tbody>
                    {result.errors.flatMap((rec) => rec.errors.map((err, i) => (
                      <tr key={`${rec.record}-${err.field}-${i}`}>
                        <td data-label="Record">{i === 0 ? `#${rec.record}` : ''}</td>
                        <td data-label="Field"><code>{err.field}</code></td>
                        <td data-label="Problem">{err.message}</td>
                      </tr>
                    )))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          <div className="form-actions">
            <button type="button" className="btn btn-secondary" onClick={reset}>Import another file</button>
            {result.successful > 0 && (
              <Link to="/tickets" className="btn btn-primary">View tickets<Icon name="chevronRight" size={16} /></Link>
            )}
          </div>
        </section>
      )}
    </>
  );
}
