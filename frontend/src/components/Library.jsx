import React, { useEffect, useRef, useState } from 'react';
import { checkFile, extractText } from '../api.js';
import {
  WORDS_PER_SEC, clearLog, countWords, formatMinutes, getLog, getPosition, logEvent, newId,
} from '../storage.js';
import { makeSampleDoc } from '/home/utkarsh/Human Intercation/frontend/src/Sample.js';

function docStats(doc) {
  const sentences = doc.blocks.flatMap((b) => b.sentences);
  const pos = getPosition(doc.id);
  if (pos >= sentences.length) return { pct: 100, finished: true, left: '' };
  const wordsLeft = sentences.slice(pos).reduce((n, s) => n + countWords(s), 0);
  return {
    pct: Math.round((pos / sentences.length) * 100),
    finished: false,
    left: formatMinutes(wordsLeft / WORDS_PER_SEC),
  };
}

export default function Library({ docs, onAdd, onOpen, onDelete }) {
  const [upload, setUpload] = useState(null); // { name, phase, percent, cancel }
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState(null);   // { message, file }
  const [dragging, setDragging] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const busy = !!upload;

  // Elapsed-time counter so a slow scan never looks frozen
  useEffect(() => {
    if (!busy) return undefined;
    setSeconds(0);
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [busy]);

  const handleFile = async (file) => {
    if (!file || busy) return;
    if (fileRef.current) fileRef.current.value = '';
    if (cameraRef.current) cameraRef.current.value = '';
    const problem = checkFile(file);
    if (problem) {
      setError({ message: problem });
      logEvent('upload_rejected', { mime: file.type, kb: Math.round(file.size / 1024) });
      return;
    }
    setError(null);
    const started = performance.now();
    logEvent('upload_start', { name: file.name, mime: file.type, kb: Math.round(file.size / 1024) });
    const job = extractText(file, (phase, percent) => setUpload((u) => (u ? { ...u, phase, percent } : u)));
    setUpload({ name: file.name, phase: 'uploading', percent: 0, cancel: job.cancel });
    try {
      const data = await job.promise;
      const doc = { id: newId(), createdAt: Date.now(), ...data };
      logEvent('upload_done', { doc: doc.id, ms: Math.round(performance.now() - started), source: data.source });
      onAdd(doc);
      onOpen(doc);
    } catch (e) {
      if (e.cancelled) logEvent('upload_cancelled', { afterMs: Math.round(performance.now() - started) });
      else { setError({ message: e.message, file }); logEvent('upload_error', { message: e.message }); }
    } finally {
      setUpload(null);
    }
  };

  const addSample = () => {
    const doc = makeSampleDoc(newId());
    logEvent('sample_added', { doc: doc.id });
    onAdd(doc);
    onOpen(doc);
  };

  const exportLog = () => {
    const blob = new Blob([JSON.stringify(getLog(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `study-log-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`;
    a.click();
  };

  const statusText = () => {
    if (!upload) return '';
    if (upload.phase === 'uploading') return `Uploading ${upload.name}… ${upload.percent}%`;
    return `Reading the text… ${seconds}s`;
  };

  return (
    <div className="screen library">
      <header className="topbar"><div className="title"><strong>Listen Reader</strong><small>Listen to your course readings</small></div></header>

      <section
        className={dragging ? 'add dragging' : 'add'}
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files[0]); }}
      >
        <button className="primary big" disabled={busy} onClick={() => cameraRef.current.click()}>📷 Photograph a page</button>
        <button className="big" disabled={busy} onClick={() => fileRef.current.click()}>Upload a PDF or photo</button>
        <p className="hint center">or drag a file here · PDF, JPG or PNG up to 20 MB</p>
        <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => handleFile(e.target.files[0])} />
        <input ref={fileRef} type="file" accept="application/pdf,image/*" hidden onChange={(e) => handleFile(e.target.files[0])} />

        {upload && (
          <div className="status-card" role="status" aria-live="polite">
            <div className="status-line">
              <span className="spinner" aria-hidden="true" />
              <span className="status-text">{statusText()}</span>
              <button className="small" onClick={upload.cancel}>Cancel</button>
            </div>
            <div className="progress">
              <div className={upload.phase === 'reading' ? 'indeterminate' : ''} style={upload.phase === 'uploading' ? { width: `${upload.percent}%` } : undefined} />
            </div>
            {upload.phase === 'reading' && seconds >= 10 && (
              <small>Still working. Scanned pages take a few seconds each, so longer readings take a little longer.</small>
            )}
          </div>
        )}

        {error && (
          <div className="error-card" role="alert">
            <p>{error.message}</p>
            <div className="row start">
              {error.file && <button className="small" onClick={() => handleFile(error.file)}>Try again</button>}
              <button className="small" onClick={() => setError(null)}>Dismiss</button>
            </div>
          </div>
        )}
      </section>

      <h2 className="list-title">Your readings</h2>
      <ul className="docs">
        {docs.length === 0 && (
          <li className="empty">
            <p>No readings yet. Add one above, or try the sample first to see how it works.</p>
            <button onClick={addSample}>▶ Try a sample reading</button>
          </li>
        )}
        {docs.map((d) => {
          const { pct, finished, left } = docStats(d);
          return (
            <li key={d.id}>
              <button className="doc" onClick={() => onOpen(d)}>
                <strong>{d.title}</strong>
                <small>
                  {d.pages} page{d.pages > 1 ? 's' : ''} · {finished ? '✓ Finished' : pct > 0 ? `${left} left` : `${left} to listen`}
                </small>
                <span className="mini-progress"><span style={{ width: `${pct}%` }} /></span>
              </button>
              <button className="icon" aria-label={`Delete ${d.title}`} onClick={() => onDelete(d.id)}>✕</button>
            </li>
          );
        })}
      </ul>
      {docs.length > 0 && !docs.some((d) => d.source === 'sample') && (
        <button className="link" onClick={addSample}>Add the sample reading</button>
      )}

      <footer className="study">
        <span>User study log</span>
        <button onClick={exportLog}>Export</button>
        <button onClick={() => setConfirmClear(true)}>Clear</button>
      </footer>

      {confirmClear && (
        // Only confirm actions that destroy data, say exactly what happens, and avoid Yes/No buttons
        <div className="sheet-backdrop center" onClick={() => setConfirmClear(false)}>
          <div className="dialog" role="alertdialog" aria-modal="true" aria-labelledby="clear-title" onClick={(e) => e.stopPropagation()}>
            <h3 id="clear-title">Clear {getLog().length} logged events?</h3>
            <p>The study log on this device will be deleted. This can't be undone, so export it first if you still need it.</p>
            <div className="dialog-actions">
              <button className="primary" onClick={() => { exportLog(); clearLog(); setConfirmClear(false); }}>Export, then clear</button>
              <button onClick={() => { clearLog(); setConfirmClear(false); }}>Clear without exporting</button>
              <button onClick={() => setConfirmClear(false)}>Keep the log</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}