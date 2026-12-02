import React from 'react';
import { logEvent } from '/home/utkarsh/Human Intercation/frontend/src/storage.js';

const THEMES = [['light', 'Light'], ['sepia', 'Sepia'], ['dark', 'Dark']];
const FONTS = [['standard', 'Standard'], ['easy', 'Easy-read']];

function Segmented({ label, options, value, onChange }) {
  return (
    <div className="setting">
      <span className="setting-label">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map(([v, text]) => (
          <button key={v} className={v === value ? 'on' : ''} aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </div>
  );
}

export default function Settings({ prefs, updatePrefs, speech, changeSpeed, speeds }) {
  const set = (key, value) => { updatePrefs({ [key]: value }); logEvent('setting_change', { key, value }); };
  const size = Math.round(prefs.size * 100) / 100;

  return (
    <div className="settings">
      <div className="setting">
        <span className="setting-label">Text size</span>
        <div className="row start">
          <button onClick={() => set('size', Math.max(0.9, size - 0.1))} aria-label="Smaller text" disabled={size <= 0.9}>A−</button>
          <span className="size-value">{Math.round(size * 100)}%</span>
          <button onClick={() => set('size', Math.min(1.8, size + 0.1))} aria-label="Larger text" disabled={size >= 1.8}>A+</button>
        </div>
      </div>

      <Segmented label="Theme" options={THEMES} value={prefs.theme} onChange={(v) => set('theme', v)} />
      <Segmented label="Font" options={FONTS} value={prefs.font} onChange={(v) => set('font', v)} />
      <Segmented label="Speed" options={speeds.map((r) => [r, `${r}×`])} value={speech.rate} onChange={changeSpeed} />

      {speech.voices.length > 0 && (
        <label className="setting">
          <span className="setting-label">Voice</span>
          <select value={speech.voiceName} onChange={(e) => { speech.setVoice(e.target.value); set('voice', e.target.value); }}>
            {speech.voices.map((v) => <option key={v.name} value={v.name}>{v.name} ({v.lang})</option>)}
          </select>
        </label>
      )}

      <p className="hint">Shortcuts on a keyboard: Space play/pause · ← → skip 15 s · F focus mode</p>
    </div>
  );
}