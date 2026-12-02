import { useCallback, useEffect, useRef, useState } from 'react';
import { WORDS_PER_SEC } from './storage.js';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : null;

/**
 * Reads a list of sentences aloud one at a time with the browser's built-in voice.
 * Speaking sentence-by-sentence is what makes highlighting, seeking and resuming possible.
 */
export function useSpeech(sentences, { startIndex = 0, onIndexChange, onFinish, initialRate = 1, preferredVoice = '' } = {}) {
  const [index, setIndex] = useState(startIndex);
  const [playing, setPlaying] = useState(false);
  const [rate, setRateState] = useState(initialRate);
  const [voices, setVoices] = useState([]);
  const [voiceName, setVoiceName] = useState('');

  const run = useRef(0); // bumping this invalidates any utterance callbacks still in flight
  const indexRef = useRef(startIndex);
  const rateRef = useRef(initialRate);
  const voiceRef = useRef(null);
  const onIndexRef = useRef(onIndexChange);
  onIndexRef.current = onIndexChange;
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  useEffect(() => {
    if (!synth) return;
    const load = () => {
      const all = synth.getVoices().filter((v) => v.lang.startsWith('en'));
      setVoices(all);
      if (!voiceRef.current && all.length) {
        voiceRef.current = all.find((v) => v.name === preferredVoice)
          || all.find((v) => v.lang === 'en-GB') || all.find((v) => v.default) || all[0];
        setVoiceName(voiceRef.current.name);
      }
    };
    load();
    synth.addEventListener?.('voiceschanged', load);
    return () => synth.removeEventListener?.('voiceschanged', load);
  }, []);

  const goTo = useCallback((i) => {
    indexRef.current = i;
    setIndex(i);
    onIndexRef.current?.(i);
  }, []);

  const speakFrom = useCallback((start) => {
    if (!synth) return;
    const myRun = ++run.current;
    const step = (k) => {
      if (myRun !== run.current) return;
      if (k >= sentences.length) { setPlaying(false); onFinishRef.current?.(); return; }
      goTo(k);
      const u = new SpeechSynthesisUtterance(sentences[k].text);
      u.rate = rateRef.current;
      if (voiceRef.current) { u.voice = voiceRef.current; u.lang = voiceRef.current.lang; }
      u.onend = () => { if (myRun === run.current) step(k + 1); };
      u.onerror = (e) => {
        if (myRun === run.current && e.error !== 'interrupted' && e.error !== 'canceled') step(k + 1);
      };
      synth.speak(u);
    };
    setPlaying(true);
    if (synth.speaking || synth.pending) {
      synth.cancel();
      setTimeout(() => step(start), 60); // Chrome drops speech queued straight after cancel()
    } else {
      step(start); // call directly so iOS still counts it as part of the tap
    }
  }, [sentences, goTo]);

  const pause = useCallback(() => {
    run.current++;
    synth?.cancel();
    setPlaying(false);
  }, []);

  const play = useCallback(() => speakFrom(indexRef.current), [speakFrom]);

  const seek = useCallback((i) => {
    const target = Math.max(0, Math.min(sentences.length - 1, i));
    if (playing) speakFrom(target);
    else goTo(target);
  }, [sentences.length, playing, speakFrom, goTo]);

  // Move back/forward by roughly N seconds of speech, counted in whole sentences
  const skipSeconds = useCallback((seconds) => {
    const wordsToSkip = Math.abs(seconds) * WORDS_PER_SEC * rateRef.current;
    const dir = Math.sign(seconds);
    let i = indexRef.current;
    let words = 0;
    while (words < wordsToSkip) {
      const next = i + dir;
      if (next < 0 || next >= sentences.length) break;
      i = next;
      words += sentences[i].text.split(/\s+/).length;
    }
    seek(i);
  }, [sentences, seek]);

  const setRate = useCallback((r) => {
    rateRef.current = r;
    setRateState(r);
    if (playing) speakFrom(indexRef.current); // restart the current sentence at the new speed
  }, [playing, speakFrom]);

  const setVoice = useCallback((name) => {
    voiceRef.current = voices.find((v) => v.name === name) || null;
    setVoiceName(name);
    if (playing) speakFrom(indexRef.current);
  }, [voices, playing, speakFrom]);

  useEffect(() => () => { run.current++; synth?.cancel(); }, []); // stop speaking on unmount

  return {
    supported: !!synth, index, playing, rate, voices, voiceName,
    play, pause, seek, skipSeconds, setRate, setVoice,
  };
}