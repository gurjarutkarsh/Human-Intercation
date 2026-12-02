// By default requests go to /api on the same address as the app, and Vite forwards them
// to the backend (see vite.config.js). Set VITE_API_URL only if the backend is hosted elsewhere.
const API = import.meta.env.VITE_API_URL || '/api';

export const MAX_MB = 20;

// Error messages are written from the student's point of view: what happened and what to do next.
const MESSAGES = {
  network: "Couldn't connect to Listen Reader. Check your internet connection and try again.",
  415: "This file type can't be read. Upload a PDF, or a photo in JPG or PNG format.",
  422: 'No text could be found. A sharper, well-lit photo of the page usually works.',
  server: 'Something went wrong while reading this file. Try again, or try a different file.',
};

/** Check the file before uploading so obvious problems are caught straight away. */
export function checkFile(file) {
  const okType = file.type === 'application/pdf' || file.type.startsWith('image/') || /\.pdf$/i.test(file.name);
  if (!okType) return MESSAGES[415];
  const mb = file.size / (1024 * 1024);
  if (mb > MAX_MB) return `This file is ${mb.toFixed(0)} MB. Files up to ${MAX_MB} MB can be read, so try a single chapter instead.`;
  if (file.size === 0) return 'This file is empty. Try choosing it again.';
  return null;
}

/**
 * Upload a file and get the readable text back.
 * Uses XMLHttpRequest (not fetch) so real upload progress can be shown.
 * onPhase(phase, percent): 'uploading' with 0-100, then 'reading' while the server works.
 * Returns { promise, cancel }.
 */
export function extractText(file, onPhase = () => {}) {
  const xhr = new XMLHttpRequest();
  const promise = new Promise((resolve, reject) => {
    xhr.open('POST', `${API}/ocr`);
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onPhase('uploading', Math.round((e.loaded / e.total) * 100)); };
    xhr.upload.onload = () => onPhase('reading', 100);
    xhr.onerror = () => reject(new Error(MESSAGES.network));
    xhr.onabort = () => reject(Object.assign(new Error('cancelled'), { cancelled: true }));
    xhr.onload = () => {
      const data = xhr.response || {};
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      if (xhr.status === 413) return reject(new Error(data.detail || MESSAGES.server));
      reject(new Error(MESSAGES[xhr.status] || MESSAGES.server));
    };
    const body = new FormData();
    body.append('file', file);
    onPhase('uploading', 0);
    xhr.send(body);
  });
  return { promise, cancel: () => xhr.abort() };
}