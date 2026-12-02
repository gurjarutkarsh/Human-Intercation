import React, { useCallback, useEffect, useRef, useState } from 'react';
import Library from './components/Library.jsx';
import Player from './components/Player.jsx';
import {
  clearPosition, getPosition, loadDocs, loadPrefs, logEvent, saveDocs, savePrefs, setPosition,
} from './storage.js';

export default function App() {
  const [docs, setDocs] = useState(loadDocs);
  const [openDoc, setOpenDoc] = useState(null);
  const [prefs, setPrefs] = useState(loadPrefs);
  const [undo, setUndo] = useState(null); // { doc, index, pos } after a delete
  const undoTimer = useRef(null);

  const update = (next) => { setDocs(next); saveDocs(next); };

  const updatePrefs = useCallback((patch) => {
    setPrefs((p) => { const next = { ...p, ...patch }; savePrefs(next); return next; });
  }, []);

  // Theme, text size and font apply to the whole app through attributes on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = prefs.theme;
    root.dataset.font = prefs.font;
    root.style.setProperty('--reading-size', `${prefs.size}rem`);
  }, [prefs.theme, prefs.font, prefs.size]);

  // Delete straight away, but offer Undo for a few seconds instead of an "Are you sure?" pop-up
  const deleteDoc = (id) => {
    const index = docs.findIndex((d) => d.id === id);
    if (index < 0) return;
    const doc = docs[index];
    clearTimeout(undoTimer.current);
    if (undo) clearPosition(undo.doc.id); // the previous undo chance has gone
    setUndo({ doc, index, pos: getPosition(id) });
    update(docs.filter((d) => d.id !== id));
    logEvent('delete_doc', { doc: id });
    undoTimer.current = setTimeout(() => { clearPosition(id); setUndo(null); }, 6000);
  };

  const undoDelete = () => {
    clearTimeout(undoTimer.current);
    const next = [...docs];
    next.splice(undo.index, 0, undo.doc);
    update(next);
    setPosition(undo.doc.id, undo.pos);
    logEvent('undo_delete', { doc: undo.doc.id });
    setUndo(null);
  };

  return (
    <>
      {openDoc ? (
        <Player
          key={openDoc.id}
          doc={openDoc}
          prefs={prefs}
          updatePrefs={updatePrefs}
          onBack={() => { logEvent('close_doc', { doc: openDoc.id }); setOpenDoc(null); }}
        />
      ) : (
        <Library docs={docs} onAdd={(doc) => update([doc, ...docs])} onOpen={setOpenDoc} onDelete={deleteDoc} />
      )}

      {undo && !openDoc && (
        <div className="toast" role="status">
          <span>Deleted “{undo.doc.title.slice(0, 30)}”</span>
          <button onClick={undoDelete}>Undo</button>
        </div>
      )}
    </>
  );
}