import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSpeech } from '../useSpeech.js';
import {
  WORDS_PER_SEC, clearPosition, countWords, formatMinutes, getPosition, logEvent, setPosition,
} from '../storage.js';
import Settings from '/home/utkarsh/Human Intercation/frontend/src/Settings.jsx';

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export default function Player({ doc, prefs, updatePrefs, onBack }) {
  // Flatten blocks into one list of sentences, remembering which block each came from
  const sentences = useMemo(
    () => doc.blocks.flatMap((b) => b.sentences.map((text) => ({ text, blockId: b.id, words: countWords(text) }))),
    [doc],
  );
  const blockStart = useMemo(() => {
    const m = {};
    sentences.forEach((s, i) => { if (m[s.blockId] === undefined) m[s.blockId] = i; });
    return m;
  }, [sentences]);
  const headings = doc.blocks.filter((b) => b.type === 'heading');

  const saved = useMemo(() => getPosition(doc.id), [doc.id]);
  const [showResume, setShowResume] = useState(saved > 0 && saved < sentences.length);
  const [sheet, setSheet] = useState(null);        // 'sections' | 'settings' | null
  const [showSpeeds, setShowSpeeds] = useState(false);
  const [follow, setFollow] = useState(true);      // auto-scroll with the voice
  const [finished, setFinished] = useState(false);

  const speech = useSpeech(sentences, {
    startIndex: showResume ? saved : 0,
    onIndexChange: (i) => setPosition(doc.id, i),
    onFinish: () => {
      setFinished(true);
      setPosition(doc.id, sentences.length); // marks the reading as finished in the library
      logEvent('finished', { doc: doc.id });
    },
    initialRate: prefs.rate,
    preferredVoice: prefs.voice,
  });

  // ----- derived values -----
  const currentSection = [...headings].reverse().find((h) => blockStart[h.id] <= speech.index);
  const progress = sentences.length ? Math.round(((speech.index + 1) / sentences.length) * 100) : 0;
  const wordsLeft = sentences.slice(speech.index).reduce((n, s) => n + s.words, 0);
  const timeLeft = formatMinutes(wordsLeft / (WORDS_PER_SEC * speech.rate));
  const totalTime = formatMinutes(sentences.reduce((n, s) => n + s.words, 0) / (WORDS_PER_SEC * speech.rate));

  const toggleFocus = () => {
    const v = prefs.view === 'focus' ? 'page' : 'focus';
    updatePrefs({ view: v });
    logEvent('view_change', { to: v });
  };

  const listenAgain = () => {
    setFinished(false);
    setPosition(doc.id, 0);
    speech.seek(0);
    speech.play();
    logEvent('listen_again', { doc: doc.id });
  };

  // ----- actions (all logged for the user study) -----
  const togglePlay = useCallback(() => {
    if (speech.playing) { speech.pause(); logEvent('pause', { at: speech.index }); }
    else { setShowResume(false); setFollow(true); speech.play(); logEvent('play', { at: speech.index }); }
  }, [speech]);

  const skip = useCallback((secs) => {
    speech.skipSeconds(secs);
    setFollow(true);
    logEvent(secs < 0 ? 'rewind_15' : 'forward_15');
  }, [speech]);

  const changeSpeed = (r) => {
    speech.setRate(r);
    updatePrefs({ rate: r });
    logEvent('speed_change', { to: r });
  };

  const jumpTo = (i, how) => {
    speech.seek(i);
    setShowResume(false);
    setFollow(true);
    logEvent(how, { to: i });
  };

  // ----- keep the current sentence in view; stop following if the user scrolls themselves -----
  const activeRef = useRef(null);
  useEffect(() => {
    if (follow && prefs.view === 'page') activeRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [speech.index, follow, prefs.view]);

  useEffect(() => {
    const userScroll = () => { if (speech.playing) setFollow(false); };
    window.addEventListener('wheel', userScroll, { passive: true });
    window.addEventListener('touchmove', userScroll, { passive: true });
    return () => {
      window.removeEventListener('wheel', userScroll);
      window.removeEventListener('touchmove', userScroll);
    };
  }, [speech.playing]);

  // ----- keyboard shortcuts (laptop testing): space, arrows, F -----
  useEffect(() => {
    const onKey = (e) => {
      const tag = e.target.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (tag === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) return; // the focused button handles it
      if (e.key === ' ') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowLeft') skip(-15);
      else if (e.key === 'ArrowRight') skip(15);
      else if (e.key.toLowerCase() === 'f') toggleFocus();
      else if (e.key === 'Escape') setSheet(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [togglePlay, skip, toggleFocus]);

  // ----- keep the screen on while listening (supported browsers, https or localhost) -----
  useEffect(() => {
    if (!speech.playing || !('wakeLock' in navigator)) return undefined;
    let lock = null;
    navigator.wakeLock.request('screen').then((l) => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, [speech.playing]);

  useEffect(() => { logEvent('open_doc', { doc: doc.id, savedPosition: saved }); }, [doc.id, saved]);

  if (!speech.supported) {
    return <div className="screen"><p className="error pad">This browser can't read text aloud. Try Chrome, Edge or Safari.</p></div>;
  }

  const cur = sentences[speech.index];

  return (
    <div className="screen player">
      <header className="topbar">
        <button className="icon" onClick={() => { speech.pause(); onBack(); }} aria-label="Back to library">←</button>
        <div className="title">
          <strong>{doc.title}</strong>
          <small>{currentSection && currentSection.text !== doc.title ? currentSection.text : `${doc.pages} page${doc.pages > 1 ? 's' : ''}`}</small>
        </div>
        <button className="icon" onClick={() => setSheet('settings')} aria-label="Reading settings" title="Text size, theme, voice">Aa</button>
        {headings.length > 0 && (
          <button className="chip" onClick={() => setSheet('sections')} title="Jump to a section">Contents</button>
        )}
      </header>

      {showResume && (
        <div className="resume" role="status">
          <p>Continue where you left off?</p>
          <q>{sentences[saved].text.slice(0, 90)}{sentences[saved].text.length > 90 ? '…' : ''}</q>
          <div className="row start">
            <button className="primary" onClick={() => { setShowResume(false); speech.seek(saved); speech.play(); logEvent('resume_continue', { at: saved }); }}>Continue</button>
            <button onClick={() => { setShowResume(false); clearPosition(doc.id); speech.seek(0); logEvent('resume_start_over'); }}>Start over</button>
          </div>
        </div>
      )}

      {!prefs.tipSeen && !showResume && (
        <div className="tip" role="note">
          <p><strong>Tip:</strong> tap any sentence to jump to it. <em>Contents</em> skips to a section, and <em>Aa</em> changes the text size and theme.</p>
          <button className="small" onClick={() => { updatePrefs({ tipSeen: true }); logEvent('tip_dismissed'); }}>Got it</button>
        </div>
      )}

      {prefs.view === 'focus' ? (
        <article className="focus" aria-live="polite">
          {currentSection && currentSection.text !== cur.text && <p className="focus-section">{currentSection.text}</p>}
          {speech.index > 0 && (
            <p className="focus-side" onClick={() => jumpTo(speech.index - 1, 'tap_sentence')}>{sentences[speech.index - 1].text}</p>
          )}
          <p className="focus-current">{cur.text}</p>
          {speech.index < sentences.length - 1 && (
            <p className="focus-side" onClick={() => jumpTo(speech.index + 1, 'tap_sentence')}>{sentences[speech.index + 1].text}</p>
          )}
        </article>
      ) : (
        <article className="reading">
          {doc.blocks.map((b) => {
            const Tag = b.type === 'heading' ? 'h2' : 'p';
            return (
              <Tag key={b.id} dir="auto">
                {b.sentences.map((s, j) => {
                  const i = blockStart[b.id] + j;
                  const active = i === speech.index;
                  return (
                    <span key={j} ref={active ? activeRef : null} className={active ? 'sentence active' : 'sentence'} onClick={() => jumpTo(i, 'tap_sentence')}>
                      {s}{' '}
                    </span>
                  );
                })}
              </Tag>
            );
          })}
        </article>
      )}

      {!follow && speech.playing && prefs.view === 'page' && (
        <button className="back-to-current" onClick={() => { setFollow(true); logEvent('back_to_current'); }}>↓ Back to current sentence</button>
      )}

      <footer className="controls">
        <div className="progress-row">
          <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${progress}%` }} /></div>
          <span>{progress}% · {timeLeft} left</span>
        </div>

        {showSpeeds && (
          <div className="segmented" role="group" aria-label="Reading speed">
            {SPEEDS.map((r) => (
              <button key={r} className={r === speech.rate ? 'on' : ''} onClick={() => { changeSpeed(r); setShowSpeeds(false); }}>{r}×</button>
            ))}
          </div>
        )}

        <div className="row">
          <button className="chip" onClick={() => setShowSpeeds((v) => !v)} aria-expanded={showSpeeds} aria-label={`Speed ${speech.rate} times, change`}>{speech.rate}× ▾</button>
          <button className="icon big" onClick={() => skip(-15)} aria-label="Back 15 seconds">↺15</button>
          <button className="play" onClick={togglePlay} aria-label={speech.playing ? 'Pause' : 'Play'}>{speech.playing ? '❚❚' : '▶'}</button>
          <button className="icon big" onClick={() => skip(15)} aria-label="Forward 15 seconds">15↻</button>
          <button className={prefs.view === 'focus' ? 'chip on' : 'chip'} onClick={toggleFocus} aria-pressed={prefs.view === 'focus'} title="Show one sentence at a time">Focus</button>
        </div>
      </footer>

      {finished && (
        <div className="sheet-backdrop center">
          <div className="dialog finished" role="dialog" aria-modal="true" aria-labelledby="done-title">
            <p className="big-tick" aria-hidden="true">✓</p>
            <h3 id="done-title">Reading finished</h3>
            <p>That was about {totalTime} of listening for “{doc.title}”.</p>
            <div className="dialog-actions">
              <button className="primary" onClick={onBack}>Back to my readings</button>
              <button onClick={listenAgain}>Listen again</button>
            </div>
          </div>
        </div>
      )}

      {sheet && (
        <div className="sheet-backdrop" onClick={() => setSheet(null)}>
          <div className="sheet" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-head">
              <h3>{sheet === 'sections' ? 'Contents' : 'Reading settings'}</h3>
              <button className="icon" onClick={() => setSheet(null)} aria-label="Close">✕</button>
            </div>
            {sheet === 'sections' ? (
              headings.map((h) => (
                <button key={h.id} className={currentSection?.id === h.id ? 'section current' : 'section'}
                  onClick={() => { jumpTo(blockStart[h.id], 'jump_section'); setSheet(null); }}>
                  <span>{h.text}</span><small>p. {h.page}</small>
                </button>
              ))
            ) : (
              <Settings prefs={prefs} updatePrefs={updatePrefs} speech={speech} changeSpeed={changeSpeed} speeds={SPEEDS} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}