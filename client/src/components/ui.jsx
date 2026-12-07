import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { initials } from '../lib/format.js';
import { useSession } from '../lib/session.jsx';

export function Wordmark({ size = 'md' }) {
  const big = size === 'lg';
  return (
    <span className="inline-flex items-center gap-2 select-none">
      <svg viewBox="0 0 40 32" className={big ? 'h-10 w-12' : 'h-6 w-8'} aria-hidden>
        <path d="M4 30 L16 2 L21 2 L9 30 Z" fill="#7B2FF7" />
        <path d="M15 30 L27 2 L32 2 L20 30 Z" fill="#F5B82E" />
        <circle cx="33" cy="26" r="4" fill="#EEF0FF" />
      </svg>
      <span className={`font-display font-semibold leading-none tracking-wide ${big ? 'text-6xl' : 'text-3xl'}`}>
        IPL <span className="text-gold">ARENA</span>
      </span>
    </span>
  );
}

const VARIANTS = {
  gold: 'bg-gold text-night hover:bg-amber shadow-gold',
  volt: 'bg-volt text-white hover:bg-[#8d4bff] shadow-neon',
  ghost: 'border border-line text-chalk hover:border-lilac hover:bg-panel',
  danger: 'border border-alarm/60 text-alarm hover:bg-alarm/10',
  plain: 'text-haze hover:text-chalk',
};

export function Button({ variant = 'ghost', className = '', size = 'md', ...props }) {
  const sz = size === 'lg' ? 'px-6 py-3 text-lg' : size === 'sm' ? 'px-3 py-1.5 text-sm' : 'px-4 py-2';
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${sz} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, hint, error, className = '', ...props }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-haze">{label}</span>
      <input
        className="w-full rounded border border-line bg-night/70 px-3 py-2 text-chalk placeholder:text-haze/50 focus:border-lilac focus:outline-none"
        {...props}
      />
      {hint && !error && <span className="mt-1 block text-xs text-haze">{hint}</span>}
      {error && <span className="mt-1 block text-sm text-alarm">{error}</span>}
    </label>
  );
}

export function Select({ label, children, className = '', ...props }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-medium text-haze">{label}</span>
      <select className="w-full rounded border border-line bg-night/70 px-3 py-2 text-chalk focus:border-lilac focus:outline-none" {...props}>
        {children}
      </select>
    </label>
  );
}

export function TeamBadge({ code, size = 40, ring = false, className = '' }) {
  const { teamByCode } = useSession();
  const t = teamByCode[code];
  if (!t) return <span className={`inline-block rounded-full bg-panel ${className}`} style={{ width: size, height: size }} />;
  return (
    <span
      title={t.name}
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full font-display font-semibold leading-none ${className}`}
      style={{
        width: size,
        height: size,
        fontSize: size * (code.length > 3 ? 0.3 : 0.38),
        background: `radial-gradient(circle at 30% 25%, ${t.primary}, ${t.primary} 55%, ${t.secondary})`,
        color: t.text,
        boxShadow: ring ? `0 0 0 2px ${t.secondary}, 0 0 18px ${t.primary}` : `inset 0 0 0 2px ${t.secondary}`,
      }}
    >
      <span style={{ marginTop: size * 0.08 }}>{code}</span>
    </span>
  );
}

// Player photos are not bundled (licensing), so each player gets a monogram
// portrait in their role colour.
const ROLE_HUE = { BAT: '#F5B82E', BOWL: '#22D39A', AR: '#B48CFF', WK: '#5CC8FF' };
export function PlayerAvatar({ player, size = 56 }) {
  const hue = ROLE_HUE[player?.roleCode] || '#9AA2D6';
  return (
    <span
      className="relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-display font-semibold"
      style={{
        width: size,
        height: size,
        fontSize: size * 0.42,
        background: `radial-gradient(circle at 50% 0%, ${hue}55, #131C4A 70%)`,
        boxShadow: `inset 0 0 0 2px ${hue}aa`,
        color: hue,
      }}
      aria-hidden
    >
      <span style={{ marginTop: size * 0.1 }}>{initials(player?.name)}</span>
    </span>
  );
}

export function RolePill({ roleCode, children }) {
  return (
    <span
      className="inline-flex items-center rounded-sm px-1.5 pt-0.5 text-xs font-semibold"
      style={{ color: ROLE_HUE[roleCode], background: `${ROLE_HUE[roleCode]}1f` }}
    >
      {children}
    </span>
  );
}

export function Dot({ on }) {
  return <span className={`inline-block h-2 w-2 rounded-full ${on ? 'bg-pitch shadow-[0_0_8px_#22D39A]' : 'bg-haze/40'}`} />;
}

export function Modal({ open, onClose, title, children, wide }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === 'Escape' && onClose?.();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);
  return createPortal(
    <AnimatePresence>
      {open && (
        <motion.div className="fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            role="dialog"
            aria-label={title}
            className={`panel neon-edge max-h-[90vh] w-full overflow-y-auto scroll-thin p-5 ${wide ? 'max-w-4xl' : 'max-w-lg'}`}
            initial={{ y: 20, scale: 0.98 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 10, opacity: 0 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-4">
              <h2 className="font-display text-3xl leading-none">{title}</h2>
              <button onClick={onClose} className="text-2xl leading-none text-haze hover:text-chalk" aria-label="Close">
                ×
              </button>
            </div>
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Toast({ message, onDone, tone = 'alarm' }) {
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(onDone, 3500);
    return () => clearTimeout(t);
  }, [message, onDone]);
  return (
    <AnimatePresence>
      {message && (
        <motion.div
          role="status"
          className={`fixed bottom-6 left-1/2 z-50 max-w-md -translate-x-1/2 rounded border px-4 py-3 text-sm shadow-lg ${
            tone === 'alarm' ? 'border-alarm/60 bg-[#2a0c18] text-chalk' : 'border-pitch/60 bg-[#0b2a22] text-chalk'
          }`}
          initial={{ y: 30, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 30, opacity: 0 }}
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="flex items-center justify-center gap-3 py-16 text-haze" role="status">
      <span className="h-5 w-5 animate-spin rounded-full border-2 border-lilac border-t-transparent" />
      {label}
    </div>
  );
}
