/**
 * Pure Payment State Machine & Derived View Calculator
 *
 * Guarantees:
 * 1. Authoritative transitions only: (NONE)->PENDING|SUCCESS|FAILED, PENDING->SUCCESS|FAILED, SUCCESS->REFUNDED.
 * 2. Out-of-order, backwards, duplicate-state, or unknown transitions never mutate state ('ignored_stale').
 * 3. Derived balances, credit/debit totals, and net flows count ONLY transactions in state 'SUCCESS'.
 */

export const PAYMENT_STATES = Object.freeze({
  PENDING: 'PENDING',
  SUCCESS: 'SUCCESS',
  FAILED: 'FAILED',
  REFUNDED: 'REFUNDED'
});

const VALID_STATE_SET = new Set(Object.values(PAYMENT_STATES));

// Initial creation allows PENDING as well as direct/out-of-order SUCCESS or FAILED,
// while rejecting REFUNDED before a payment has ever reached SUCCESS.
const INITIAL_ALLOWED_STATES = new Set([
  PAYMENT_STATES.PENDING,
  PAYMENT_STATES.SUCCESS,
  PAYMENT_STATES.FAILED
]);

const ALLOWED_TRANSITIONS = Object.freeze({
  [PAYMENT_STATES.PENDING]: new Set([PAYMENT_STATES.SUCCESS, PAYMENT_STATES.FAILED]),
  [PAYMENT_STATES.SUCCESS]: new Set([PAYMENT_STATES.REFUNDED]),
  [PAYMENT_STATES.FAILED]: new Set(),
  [PAYMENT_STATES.REFUNDED]: new Set()
});

export function normalizePaymentState(state) {
  if (state === null || state === undefined) return null;
  const normalized = String(state).trim().toUpperCase();
  if (!normalized || normalized === 'NONE') return null;
  return normalized;
}

export function isValidPaymentState(state) {
  const normalized = normalizePaymentState(state);
  return normalized !== null && VALID_STATE_SET.has(normalized);
}

export function canTransitionPaymentState(currentState, targetState) {
  const from = normalizePaymentState(currentState);
  const to = normalizePaymentState(targetState);
  if (!to || !VALID_STATE_SET.has(to)) return false;

  if (from === null) {
    return INITIAL_ALLOWED_STATES.has(to);
  }
  const allowedNext = ALLOWED_TRANSITIONS[from];
  return Boolean(allowedNext && allowedNext.has(to));
}

export function applyPaymentTransition(currentState, targetState) {
  const previousState = normalizePaymentState(currentState);
  const nextCandidate = normalizePaymentState(targetState);

  if (!canTransitionPaymentState(previousState, nextCandidate)) {
    return {
      allowed: false,
      status: 'ignored_stale',
      previousState,
      nextState: previousState,
      countsTowardBalance: countsTowardBalance(previousState)
    };
  }

  return {
    allowed: true,
    status: 'applied',
    previousState,
    nextState: nextCandidate,
    countsTowardBalance: countsTowardBalance(nextCandidate)
  };
}

export function countsTowardBalance(state) {
  return normalizePaymentState(state) === PAYMENT_STATES.SUCCESS;
}

export function deriveBalanceAndViews(records = [], baseBalancePaise = 0) {
  const counts = {
    [PAYMENT_STATES.PENDING]: 0,
    [PAYMENT_STATES.SUCCESS]: 0,
    [PAYMENT_STATES.FAILED]: 0,
    [PAYMENT_STATES.REFUNDED]: 0
  };
  let totalCreditsPaise = 0;
  let totalDebitsPaise = 0;

  for (const rec of records) {
    const state = normalizePaymentState(rec?.state);
    if (!state || !(state in counts)) continue;
    counts[state] += 1;

    if (!countsTowardBalance(state)) continue;

    const amountPaise = Math.max(0, Math.round(Number(rec?.amountPaise ?? rec?.amount_paise ?? 0)));
    const txType = String(rec?.type || 'debit').trim().toLowerCase();
    if (txType === 'credit') {
      totalCreditsPaise += amountPaise;
    } else if (txType === 'debit') {
      totalDebitsPaise += amountPaise;
    }
  }

  const normalizedBase = Math.round(Number(baseBalancePaise || 0));
  const netDeltaPaise = totalCreditsPaise - totalDebitsPaise;

  return {
    baseBalancePaise: normalizedBase,
    totalCreditsPaise,
    totalDebitsPaise,
    netDeltaPaise,
    derivedBalancePaise: normalizedBase + netDeltaPaise,
    counts
  };
}
