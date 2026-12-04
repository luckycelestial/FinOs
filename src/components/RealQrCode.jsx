import React, { useMemo } from 'react';
import QRCode from 'qrcode';

/**
 * Synchronous, genuine SVG QR matrix generator for UPI URIs.
 * Generates real ISO/IEC 18004 QR modules scannable by phone cameras.
 */
export function buildUpiPayload({ upiId = 'demo@mock', name = 'FinOS Merchant', amount = 0, note = '' }) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name,
    cu: 'INR'
  });
  if (Number(amount) > 0) {
    params.set('am', String(Number(amount).toFixed(2)));
  }
  if (note) {
    params.set('tn', note);
  }
  return `upi://pay?${params.toString()}`;
}

export default function RealQrCode({
  value,
  upiId,
  name,
  amount,
  note,
  size = 176,
  fgColor = '#09090b',
  bgColor = '#ffffff'
}) {
  const payload = value || buildUpiPayload({ upiId, name, amount, note });

  const { viewBoxSize, pathData } = useMemo(() => {
    const qr = QRCode.create(payload, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const data = qr.modules.data;
    const margin = 2;
    const parts = [];

    for (let r = 0; r < count; r += 1) {
      for (let c = 0; c < count; c += 1) {
        if (data[r * count + c]) {
          parts.push(`M${c + margin} ${r + margin}h1v1h-1z`);
        }
      }
    }

    return {
      viewBoxSize: count + margin * 2,
      pathData: parts.join('')
    };
  }, [payload]);

  return (
    <svg
      viewBox={`0 0 ${viewBoxSize} ${viewBoxSize}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label={`UPI QR code for ${name || upiId || 'payment'}`}
      style={{ display: 'block', borderRadius: 10 }}
    >
      <rect width={viewBoxSize} height={viewBoxSize} fill={bgColor} />
      <path d={pathData} fill={fgColor} />
    </svg>
  );
}
