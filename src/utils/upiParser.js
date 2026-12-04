/**
 * Safe NPCI UPI QR Payload Parser & Deep-Link Builder.
 * Accepts standard `upi://pay?...` URIs or plain VPA handles (`name@bank`).
 */

const VPA_REGEX = /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9.-]{2,48}$/;

function mapMccCategory(mc) {
  const code = String(mc || '').trim();
  if (!code) return 'UPI Transfer';
  if (['5812', '5814', '5462'].includes(code)) return 'Food';
  if (['5411', '5499'].includes(code)) return 'Groceries';
  if (['4111', '4121', '4789', '5541'].includes(code)) return 'Travel';
  if (['5912', '8011', '8062'].includes(code)) return 'Healthcare';
  if (['4814', '4900'].includes(code)) return 'Bills';
  return 'UPI Transfer';
}

export function parseUpiQrPayload(rawText) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return { ok: false, error: 'Empty QR code content' };

  // Plain VPA fallback (e.g. merchant@okaxis)
  if (VPA_REGEX.test(trimmed)) {
    const upiId = trimmed.toLowerCase();
    const fallbackName = upiId.split('@')[0].replace(/[._-]+/g, ' ').trim() || 'UPI Payee';
    const prettyName = fallbackName.replace(/\b\w/g, (c) => c.toUpperCase());
    return {
      ok: true,
      merchant: {
        id: `upi_${upiId.replace(/[^a-z0-9]/g, '_')}`,
        name: prettyName,
        upiId,
        category: 'UPI Transfer',
        verified: true,
        avatarBg: '#7c3aed',
        initial: prettyName.charAt(0).toUpperCase(),
        defaultAmount: 0,
        note: '',
        isExternalRealUpi: !upiId.endsWith('@mock') && !upiId.endsWith('@mockbank'),
        rawUri: `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(prettyName)}&cu=INR`
      }
    };
  }

  // Standard UPI URI check (`upi://pay?...`)
  if (!/^upi:\/\/pay\b/i.test(trimmed)) {
    return {
      ok: false,
      error: 'Scanned QR is not a valid UPI payment code (missing upi://pay).'
    };
  }

  const queryIndex = trimmed.indexOf('?');
  const queryString = queryIndex >= 0 ? trimmed.slice(queryIndex + 1) : '';
  const params = new URLSearchParams(queryString);
  const pa = String(params.get('pa') || '').trim().toLowerCase();

  if (!VPA_REGEX.test(pa)) {
    return {
      ok: false,
      error: 'UPI QR does not contain a valid payee address (pa).'
    };
  }

  const rawPn = String(params.get('pn') || '').trim();
  const fallbackName = pa.split('@')[0].replace(/[._-]+/g, ' ').trim();
  const name = (rawPn || fallbackName || 'UPI Merchant').replace(/\+/g, ' ');
  const rawAm = parseFloat(params.get('am') || '');
  const defaultAmount = !isNaN(rawAm) && rawAm > 0 && rawAm <= 100000 ? rawAm : 0;
  const note = String(params.get('tn') || '').trim().slice(0, 60);
  const category = mapMccCategory(params.get('mc'));

  return {
    ok: true,
    merchant: {
      id: `upi_${pa.replace(/[^a-z0-9]/g, '_')}`,
      name,
      upiId: pa,
      category,
      verified: true,
      avatarBg: '#7c3aed',
      initial: name.charAt(0).toUpperCase(),
      defaultAmount,
      note,
      isExternalRealUpi: !pa.endsWith('@mock') && !pa.endsWith('@mockbank'),
      rawUri: trimmed
    }
  };
}

export function buildUpiDeepLink({ upiId, name, amount, note = '', txnRef = '' }) {
  const cleanUpi = String(upiId || '').trim();
  if (!VPA_REGEX.test(cleanUpi)) {
    throw new Error(`Invalid UPI ID for deep link: ${cleanUpi}`);
  }
  const params = new URLSearchParams({
    pa: cleanUpi,
    pn: String(name || 'UPI Payee').trim().slice(0, 60),
    cu: 'INR'
  });
  const numAmt = Number(amount);
  if (!isNaN(numAmt) && numAmt > 0) {
    params.set('am', numAmt.toFixed(2));
  }
  if (note && String(note).trim()) {
    params.set('tn', String(note).trim().slice(0, 60));
  }
  if (txnRef && String(txnRef).trim()) {
    params.set('tr', String(txnRef).trim().slice(0, 35));
  }
  return `upi://pay?${params.toString()}`;
}
