// Money is whole lakh everywhere (1 crore = 100 lakh).
export function money(l) {
  if (l == null) return '—';
  if (l >= 100) {
    const cr = l / 100;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/0$/, '')} Cr`;
  }
  return `₹${l} L`;
}

export function moneyParts(l) {
  if (l == null) return { value: '—', unit: '' };
  if (l >= 100) {
    const cr = l / 100;
    return { value: Number.isInteger(cr) ? String(cr) : cr.toFixed(2).replace(/0$/, ''), unit: 'Cr' };
  }
  return { value: String(l), unit: 'L' };
}

export const na = (v, suffix = '') => (v === null || v === undefined || v === '' ? 'Not available' : `${v}${suffix}`);

export const initials = (name = '') =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();

export const timeAgo = (t) => {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
};

export const dateTime = (t) =>
  new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
