// Integer paise monetary utilities to eliminate floating-point drift.

export function toPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid monetary value: ${rupees}`);
  }
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  if (!Number.isInteger(paise)) {
    throw new Error(`Paise amount must be an integer: ${paise}`);
  }
  return paise / 100;
}

export function addPaise(a, b) {
  return toPaise(fromPaise(a)) + toPaise(fromPaise(b));
}

export function subtractPaise(balancePaise, debitPaise) {
  if (debitPaise < 0) {
    throw new Error('Debit amount cannot be negative');
  }
  if (debitPaise > balancePaise) {
    throw new Error('Insufficient simulated funds');
  }
  return balancePaise - debitPaise;
}

export function formatPaiseINR(paise) {
  return fromPaise(paise).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}
