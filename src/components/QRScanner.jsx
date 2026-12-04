import React, { useState, useEffect, useRef, useCallback } from 'react';
import jsQR from 'jsqr';
import {
  QrCode,
  Camera,
  ImagePlus,
  Store,
  Coffee,
  BookOpen,
  Cpu,
  Award,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Zap
} from 'lucide-react';
import { DEMO_MERCHANTS } from '../utils/mockData';
import { soundFx } from '../utils/audio';
import { parseUpiQrPayload } from '../utils/upiParser';
import RealQrCode from './RealQrCode';

export default function QRScanner({
  onSelectMerchant,
  onQuickDemo,
  merchants = DEMO_MERCHANTS,
  onBack,
  personaLabel
}) {
  const [activeTab, setActiveTab] = useState('scan'); // 'scan', 'merchants', 'custom'
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [customName, setCustomName] = useState('');
  const [customUpi, setCustomUpi] = useState('');
  const [useCamera, setUseCamera] = useState(true);
  const [cameraError, setCameraError] = useState(null);
  const [scanStatus, setScanStatus] = useState('');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const scanLockRef = useRef(false);
  const shouldStreamCamera = useCamera && activeTab === 'scan';

  const stopCameraStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  }, []);

  const handleDecodedPayload = useCallback(
    (rawText) => {
      if (!rawText || scanLockRef.current) return false;
      const parsed = parseUpiQrPayload(rawText);
      if (!parsed.ok) {
        setScanStatus(parsed.error);
        return false;
      }
      scanLockRef.current = true;
      stopCameraStream();
      setUseCamera(false);
      soundFx.playScanBeep();
      onSelectMerchant(parsed.merchant);
      return true;
    },
    [onSelectMerchant, stopCameraStream]
  );

  // Camera start / stop + real-time QR frame decoding loop
  useEffect(() => {
    if (!shouldStreamCamera) {
      stopCameraStream();
      scanLockRef.current = false;
      return undefined;
    }

    let cancelled = false;
    let scanTimer = null;
    scanLockRef.current = false;
    setCameraError(null);
    setScanStatus('Point camera at any UPI QR code...');

    const detector =
      typeof window !== 'undefined' && 'BarcodeDetector' in window
        ? new window.BarcodeDetector({ formats: ['qr_code'] })
        : null;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera unavailable on this context — use Mock QR or Upload QR below.');
      setUseCamera(false);
      return undefined;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: 'environment' } } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play?.().catch(() => {});
        }

        scanTimer = setInterval(async () => {
          const video = videoRef.current;
          if (!video || video.readyState < 2 || scanLockRef.current) return;

          if (detector) {
            try {
              const codes = await detector.detect(video);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                if (handleDecodedPayload(codes[0].rawValue)) return;
              }
            } catch (_err) {
              // Fall through to jsQR canvas decode
            }
          }

          const vw = video.videoWidth;
          const vh = video.videoHeight;
          if (!vw || !vh) return;
          if (!canvasRef.current && typeof document !== 'undefined') {
            canvasRef.current = document.createElement('canvas');
          }
          const canvas = canvasRef.current;
          if (!canvas) return;

          const scale = Math.min(1, 480 / vw);
          const cw = Math.max(1, Math.round(vw * scale));
          const ch = Math.max(1, Math.round(vh * scale));
          canvas.width = cw;
          canvas.height = ch;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) return;

          ctx.drawImage(video, 0, 0, cw, ch);
          const img = ctx.getImageData(0, 0, cw, ch);
          const code = jsQR(img.data, cw, ch, { inversionAttempts: 'attemptBoth' });
          if (code?.data) {
            handleDecodedPayload(code.data);
          }
        }, 220);
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError('Camera access unavailable or denied — use Upload QR or Saved QR.');
          setUseCamera(false);
        }
      });

    return () => {
      cancelled = true;
      if (scanTimer) clearInterval(scanTimer);
      stopCameraStream();
    };
  }, [shouldStreamCamera, handleDecodedPayload, stopCameraStream]);

  // Decode UPI QR from uploaded gallery screenshot / photo
  const handleImageUpload = (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const maxSide = 960;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, canvas.width, canvas.height, {
          inversionAttempts: 'attemptBoth'
        });
        if (!decoded?.data) {
          soundFx.playErrorBeep();
          setCameraError('No readable QR code found in selected image.');
          return;
        }
        handleDecodedPayload(decoded.data);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  };

  const featuredMerchant = merchants[selectedIdx] || merchants[0] || DEMO_MERCHANTS[0];

  const handleScanPreset = (merchant) => {
    soundFx.playScanBeep();
    onSelectMerchant(merchant);
  };

  const handleCustomSubmit = (e) => {
    e.preventDefault();
    if (!customName.trim() || !customUpi.trim()) return;

    let sanitizedUpi = customUpi.trim().toLowerCase();
    if (!sanitizedUpi.includes('@')) {
      sanitizedUpi = `${sanitizedUpi}@mock`;
    }

    const customMerchant = {
      id: `custom_${Date.now()}`,
      name: customName.trim(),
      upiId: sanitizedUpi,
      category: 'UPI Transfer',
      verified: true,
      avatarBg: 'var(--persona-accent, #7c3aed)',
      initial: customName.trim().charAt(0).toUpperCase(),
      defaultAmount: 500,
      note: 'UPI payment',
      isExternalRealUpi: !sanitizedUpi.endsWith('@mock') && !sanitizedUpi.endsWith('@mockbank')
    };

    soundFx.playScanBeep();
    onSelectMerchant(customMerchant);
  };

  const getCategoryIcon = (id) => {
    switch (id) {
      case 'catering':
        return <Store size={16} />;
      case 'cafeteria':
        return <Coffee size={16} />;
      case 'bookstore':
        return <BookOpen size={16} />;
      case 'labsupplies':
        return <Cpu size={16} />;
      case 'techfest':
        return <Award size={16} />;
      default:
        return <Store size={16} />;
    }
  };

  return (
    <div className="scanner-container oled-flow-screen">
      {/* Clean Top Bar */}
      <div className="oled-flow-header">
        <button type="button" className="oled-back-btn" onClick={onBack} aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        <div className="oled-header-text">
          <span className="oled-header-title">Scan &amp; Pay</span>
          <span className="oled-header-sub">{personaLabel ? `${personaLabel} · UPI` : 'UPI QR'}</span>
        </div>
        <button
          type="button"
          className={`finos-icon-circle-btn ${useCamera ? 'active' : ''}`}
          onClick={() => setUseCamera((prev) => !prev)}
          title={useCamera ? 'Stop Camera' : 'Open Camera Scanner'}
          aria-label="Toggle camera"
        >
          <Camera size={16} />
        </button>
      </div>

      {/* Mode Selector Tabs */}
      <div className="oled-segmented-tabs">
        <button
          type="button"
          className={`oled-seg-tab ${activeTab === 'scan' ? 'active' : ''}`}
          onClick={() => setActiveTab('scan')}
        >
          <QrCode size={15} />
          <span>Scan QR</span>
        </button>
        <button
          type="button"
          className={`oled-seg-tab ${activeTab === 'merchants' ? 'active' : ''}`}
          onClick={() => setActiveTab('merchants')}
        >
          <Store size={15} />
          <span>Payees</span>
        </button>
        <button
          type="button"
          className={`oled-seg-tab ${activeTab === 'custom' ? 'active' : ''}`}
          onClick={() => setActiveTab('custom')}
        >
          <Zap size={15} />
          <span>UPI ID</span>
        </button>
      </div>

      {activeTab === 'scan' && (
        <div className="scanner-view-wrapper">
          <div className="oled-viewfinder-box">
            {useCamera ? (
              <video ref={videoRef} autoPlay playsInline muted className="camera-video-stream" />
            ) : (
              <div className="oled-qr-stage">
                <div className="oled-real-qr-frame">
                  <RealQrCode
                    upiId={featuredMerchant.upiId}
                    name={featuredMerchant.name}
                    amount={featuredMerchant.defaultAmount}
                    size={168}
                  />
                </div>
                <div className="oled-qr-meta">
                  <strong>{featuredMerchant.name}</strong>
                  <span>{featuredMerchant.upiId}</span>
                </div>
              </div>
            )}

            <div className="corner-bracket top-left" />
            <div className="corner-bracket top-right" />
            <div className="corner-bracket bottom-left" />
            <div className="corner-bracket bottom-right" />
            <div className="scanning-laser" />
          </div>

          <p className="scanner-instruction">
            {cameraError || (useCamera ? scanStatus : 'Scan with phone camera, upload a QR image, or pay saved merchant')}
          </p>

          {/* Always-visible Mock QR CTA + Gallery/Camera toggle controls */}
          <div className="scanner-actions">
            <button
              id="use-demo-qr-btn"
              type="button"
              className="oled-primary-cta"
              onClick={() => {
                stopCameraStream();
                if (onQuickDemo) onQuickDemo(featuredMerchant);
                else handleScanPreset(featuredMerchant);
              }}
            >
              <QrCode size={18} />
              <span>Mock QR · Pay {featuredMerchant.name}</span>
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
            <button
              type="button"
              className="oled-secondary-cta"
              style={{ padding: '0.58rem 0.65rem', fontSize: '0.76rem' }}
              onClick={() => setUseCamera((prev) => !prev)}
            >
              <Camera size={14} />
              <span>{useCamera ? 'Show Mock QR' : 'Open Camera'}</span>
            </button>

            <button
              type="button"
              className="oled-secondary-cta"
              style={{ padding: '0.58rem 0.65rem', fontSize: '0.76rem' }}
              onClick={() => fileInputRef.current?.click()}
            >
              <ImagePlus size={14} />
              <span>Upload QR Image</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageUpload}
              style={{ display: 'none' }}
            />
          </div>

          {/* Switch Active Merchant QR Carousel (always accessible to pick any Mock QR) */}
          {merchants.length > 1 && (
            <div className="oled-qr-picker-strip">
              {merchants.map((m, idx) => (
                <button
                  key={m.id}
                  type="button"
                  className={`oled-qr-picker-btn ${idx === selectedIdx ? 'active' : ''}`}
                  onClick={() => {
                    soundFx.playKeypadClick();
                    setSelectedIdx(idx);
                    setCameraError(null);
                  }}
                >
                  {m.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === 'merchants' && (
        <div className="preset-merchants-list">
          <div className="oled-merchant-list">
            {merchants.map((merchant) => (
              <button
                key={merchant.id}
                type="button"
                className="oled-merchant-row"
                onClick={() => handleScanPreset(merchant)}
              >
                <div
                  className="merchant-avatar"
                  style={{ background: merchant.avatarBg || 'var(--persona-accent)' }}
                >
                  {merchant.initial}
                </div>
                <div className="merchant-info">
                  <div className="merchant-title-row">
                    <span className="merchant-name">{merchant.name}</span>
                    <ShieldCheck size={14} className="verified-badge-icon" />
                  </div>
                  <span className="merchant-upi">{merchant.upiId}</span>
                  <span className="merchant-category">
                    {getCategoryIcon(merchant.id)} {merchant.category}
                  </span>
                </div>
                <ArrowRight size={17} style={{ color: '#71717a', flexShrink: 0 }} />
              </button>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'custom' && (
        <div className="custom-qr-wrapper">
          <form onSubmit={handleCustomSubmit} className="custom-merchant-form">
            <div className="form-group">
              <label>Payee Name</label>
              <input
                type="text"
                placeholder="e.g. Rohan Sharma"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                required
                className="oled-text-input"
              />
            </div>

            <div className="form-group">
              <label>UPI ID</label>
              <input
                type="text"
                placeholder="e.g. rohan@okaxis or merchant@upi"
                value={customUpi}
                onChange={(e) => setCustomUpi(e.target.value)}
                required
                className="oled-text-input"
              />
              <span className="helper-text">
                Enter any real VPA (e.g. @okaxis / @ybl) for UPI app handoff or @mock for demo
              </span>
            </div>

            {customName.trim() && customUpi.trim() && (
              <div className="oled-custom-qr-preview">
                <div className="oled-real-qr-frame">
                  <RealQrCode
                    upiId={customUpi.includes('@') ? customUpi.trim() : `${customUpi.trim()}@mock`}
                    name={customName.trim()}
                    size={128}
                  />
                </div>
                <span className="oled-header-sub">Live UPI QR ready</span>
              </div>
            )}

            <button
              type="submit"
              className="oled-primary-cta"
              disabled={!customName.trim() || !customUpi.trim()}
            >
              <ArrowRight size={18} />
              <span>Continue to Pay</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
