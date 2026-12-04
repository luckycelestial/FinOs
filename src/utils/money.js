// Integer paise monetary helpers for simulation integrity on the frontend.

export function toPaise(rupees) {
  const num = Number(rupees);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

export function fromPaise(paise) {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function subtractPaise(balancePaise, debitPaise) {
  if (debitPaise < 0) {
    throw new Error('Debit amount cannot be negative');
  }
  if (debitPaise > balancePaise) {
    throw new Error('Insufficient demo balance');
  }
  return balancePaise - debitPaise;
}

export function addPaise(balancePaise, creditPaise) {
  if (creditPaise < 0) {
    throw new Error('Credit amount cannot be negative');
  }
  return balancePaise + creditPaise;
}
