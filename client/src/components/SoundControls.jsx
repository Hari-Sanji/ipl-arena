import { useEffect, useState } from 'react';
import { sound } from '../lib/sound.js';
import { Modal } from './ui.jsx';

export function useSoundPrefs() {
  const [prefs, setPrefs] = useState(sound.prefs);
  useEffect(() => sound.subscribe(setPrefs), []);
  return prefs;
}

function Slider({ label, value, onChange }) {
  return (
    <label className="block">
      <span className="flex justify-between text-sm text-haze">
        {label}
        <span className="num text-lg text-chalk">{Math.round(value * 100)}</span>
      </span>
      <input type="range" min="0" max="1" step="0.05" value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#FFB21A]" />
    </label>
  );
}

export function SoundButton({ ambience = false }) {
  const prefs = useSoundPrefs();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (prefs.enabled && ambience) sound.startAmbience();
    return () => sound.stopAmbience();
  }, [prefs.enabled, ambience]);
  return (
    <>
      <div className="flex items-center overflow-hidden rounded border border-line">
        <button
          onClick={() => sound.set({ enabled: !prefs.enabled })}
          className={`px-3 py-1.5 text-sm font-semibold ${prefs.enabled ? 'bg-gold text-night' : 'text-haze hover:text-chalk'}`}
          aria-pressed={prefs.enabled}
        >
          {prefs.enabled ? 'Sound on' : <><span className="sm:hidden">Sound</span><span className="hidden sm:inline">Turn on sound</span></>}
        </button>
        <button onClick={() => setOpen(true)} className="border-l border-line px-2.5 py-1.5 text-haze hover:text-chalk" aria-label="Sound settings">
          <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden>
            <path d="M3 5h9v2H3zM14 4h3v4h-3zM3 13h3v2H3zM8 12h9v4H8z" />
          </svg>
        </button>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Sound settings">
        <div className="space-y-4">
          <label className="flex items-center gap-3">
            <input type="checkbox" checked={prefs.enabled} onChange={(e) => sound.set({ enabled: e.target.checked })} className="h-5 w-5 accent-[#FFB21A]" />
            Play auction sounds
          </label>
          <Slider label="Master volume" value={prefs.master} onChange={(v) => sound.set({ master: v })} />
          <Slider label="Bids, hammer and results" value={prefs.effects} onChange={(v) => sound.set({ effects: v })} />
          <Slider label="Countdown ticks and buzzer" value={prefs.countdown} onChange={(v) => sound.set({ countdown: v })} />
          <Slider label="Stadium crowd" value={prefs.ambience} onChange={(v) => sound.set({ ambience: v })} />
          <button
            className="text-sm text-lilac underline"
            onClick={() => {
              sound.unlock();
              sound.bid();
              setTimeout(() => sound.countdown(1), 400);
              setTimeout(() => sound.hammer(), 900);
            }}
          >
            Play a test sound
          </button>
        </div>
      </Modal>
    </>
  );
}
