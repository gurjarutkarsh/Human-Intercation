// Everything is kept in the browser: saved readings, listening position, settings and a study log.
const DOCS = 'lr_docs';
const POS = 'lr_pos_';
const LOG = 'lr_log';
const PREFS = 'lr_prefs';

const read = (key, fallback) => {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
};
const write = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full or blocked */ }
};

export const loadDocs = () => read(DOCS, []);
export const saveDocs = (docs) => write(DOCS, docs);

export const getPosition = (docId) => read(POS + docId, 0);
export const setPosition = (docId, index) => write(POS + docId, index);
export const clearPosition = (docId) => { try { localStorage.removeItem(POS + docId); } catch {} };

// Reading settings, remembered between visits
export const DEFAULT_PREFS = { rate: 1, voice: '', size: 1.15, theme: 'light', font: 'standard', view: 'page', tipSeen: false };
export const loadPrefs = () => ({ ...DEFAULT_PREFS, ...read(PREFS, {}) });
export const savePrefs = (prefs) => write(PREFS, prefs);

// Study log: every interaction gets a timestamp so task times can be measured in the user study.
export const logEvent = (type, data = {}) => {
  const log = read(LOG, []);
  log.push({ ...data, t: new Date().toISOString(), type });
  write(LOG, log);
};
export const getLog = () => read(LOG, []);
export const clearLog = () => write(LOG, []);

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// Helpers shared by Library and Player
export const WORDS_PER_SEC = 2.6; // ~155 words per minute at 1x
export const countWords = (text) => text.trim().split(/\s+/).filter(Boolean).length;
export const formatMinutes = (seconds) => {
  const m = Math.round(seconds / 60);
  return m < 1 ? 'under 1 min' : `${m} min`;
};