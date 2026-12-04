// Shared Parental Approval Workflow Domain Logic (Pure JS — Zero Express Imports)
// Supports states: pending | approved | declined | expired | completed | cancelled

const DEFAULT_EXPIRY_MS = 30 * 60_000;

export function normalizeApprovalExpiry(approval, nowMs = Date.now()) {
  if (!approval) return null;
  if (
    approval.status === 'pending' &&
    approval.expiresAt &&
    nowMs > Date.parse(approval.expiresAt)
  ) {
    return {
      ...approval,
      status: 'expired',
      resolutionNote: 'Approval request expired before parent review'
    };
  }
  return approval;
}

export function createApprovalRecord({
  requestId,
  teenProfileId = 'teenager',
  parentProfileId = 'parent',
  paymentIntentId,
  merchant,
  amountPaise,
  note = '',
  ttlMs = DEFAULT_EXPIRY_MS,
  now = new Date()
}) {
  if (!paymentIntentId) {
    throw new Error('paymentIntentId is required for approval creation');
  }
  if (!merchant || !merchant.name || !merchant.upiId) {
    throw new Error('Valid merchant info is required for approval creation');
  }
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('amountPaise must be a positive integer');
  }

  const createdMs = now instanceof Date ? now.getTime() : Date.now();
  return {
    requestId: requestId || `apr_${createdMs}_${Math.random().toString(36).slice(2, 7)}`,
    teenProfileId,
    parentProfileId,
    paymentIntentId,
    merchant: {
      id: merchant.id || 'merchant_custom',
      name: merchant.name,
      upiId: merchant.upiId,
      category: merchant.category || 'General'
    },
    amountPaise,
    note: String(note || '').slice(0, 120),
    createdAt: new Date(createdMs).toISOString(),
    expiresAt: new Date(createdMs + ttlMs).toISOString(),
    status: 'pending',
    resolvedBy: null,
    resolvedAt: null,
    resolutionNote: null,
    completedTxnId: null
  };
}

export function resolveApprovalRecord(approval, { actorProfile, decision, resolutionNote = '', now = new Date() }) {
  const nowMs = now instanceof Date ? now.getTime() : Date.now();
  const checked = normalizeApprovalExpiry(approval, nowMs);

  const permissions = new Set(actorProfile?.permissions || []);
  if (!permissions.has('parent:resolve_approvals')) {
    return { ok: false, status: 403, error: 'Unauthorized: only an authorized parent profile can resolve approvals.' };
  }

  if (checked.parentProfileId !== actorProfile.profileId) {
    return { ok: false, status: 403, error: 'Unauthorized: parent profile does not match request.' };
  }

  if (checked.status === 'expired') {
    return { ok: false, status: 409, error: 'Approval request has expired.', record: checked };
  }

  if (checked.status !== 'pending') {
    return { ok: false, status: 409, error: `Approval request is already ${checked.status}.`, record: checked };
  }

  if (decision !== 'approved' && decision !== 'declined') {
    return { ok: false, status: 400, error: 'Decision must be "approved" or "declined".' };
  }

  return {
    ok: true,
    record: {
      ...checked,
      status: decision,
      resolvedBy: actorProfile.profileId,
      resolvedAt: new Date(nowMs).toISOString(),
      resolutionNote: resolutionNote || (decision === 'approved' ? 'Approved by parent' : 'Declined by parent')
    }
  };
}

export function verifyAndConsumeApproval(approval, { merchantUpiId, amountPaise, paymentIntentId, txnId, now = new Date() }) {
  const nowMs = now instanceof Date ? now.getTime() : Date.now();
  const checked = normalizeApprovalExpiry(approval, nowMs);

  if (!checked) {
    return { ok: false, reason: 'Approval record not found.' };
  }
  if (checked.status === 'completed') {
    return { ok: false, reason: 'Approval has already been consumed and cannot be reused.' };
  }
  if (checked.status !== 'approved') {
    return { ok: false, reason: `Approval status is "${checked.status}", not approved.` };
  }
  if (String(checked.merchant.upiId).toLowerCase() !== String(merchantUpiId || '').toLowerCase()) {
    return { ok: false, reason: 'Merchant mismatch against authorized approval.' };
  }
  if (checked.amountPaise !== amountPaise) {
    return { ok: false, reason: 'Payment amount does not match approved amount.' };
  }
  if (paymentIntentId && checked.paymentIntentId !== paymentIntentId) {
    return { ok: false, reason: 'Payment intent ID mismatch against authorized approval.' };
  }

  return {
    ok: true,
    record: {
      ...checked,
      status: 'completed',
      completedTxnId: txnId || `TXN-APR-${nowMs}`
    }
  };
}
