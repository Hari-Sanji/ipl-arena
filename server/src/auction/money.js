// All money is stored as whole lakh (1 crore = 100 lakh).

// IPL-style increment slabs.
export function iplIncrement(current) {
  if (current < 100) return 5;
  if (current < 200) return 10;
  if (current < 500) return 20;
  return 25;
}

export function nextBidAmount(lot, config) {
  if (!lot.leader) return lot.basePrice;
  const step = config.incrementMode === 'fixed' ? config.fixedIncrement : iplIncrement(lot.currentBid);
  return lot.currentBid + step;
}

export function formatLakh(l) {
  if (l == null) return '-';
  if (l >= 100) {
    const cr = l / 100;
    return `₹${Number.isInteger(cr) ? cr : cr.toFixed(2).replace(/0$/, '')} Cr`;
  }
  return `₹${l} L`;
}
