import React, { useState, useEffect, useRef } from 'react';
import {
  QrCode,
  Camera,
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
  const [useCamera, setUseCamera] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (useCamera) {
      navigator.mediaDevices
        ?.getUserMedia({ video: { facingMode: 'environment' } })
        .then((stream) => {
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
          setCameraError(null);
        })
        .catch(() => {
          setCameraError('Camera unavailable — showing scannable demo QR');
          setUseCamera(false);
        });
    } else if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
      }
    };
  }, [useCamera]);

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
      note: 'UPI payment'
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
          title={useCamera ? 'Switch to QR Card' : 'Use Device Camera'}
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
              <video ref={videoRef} autoPlay playsInline className="camera-video-stream" />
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

          {cameraError ? (
            <p className="scanner-instruction">{cameraError}</p>
          ) : (
            <p className="scanner-instruction">
              Point camera at any UPI QR or pick a saved QR below
            </p>
          )}

          {/* Switch Active Merchant QR Carousel */}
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
                    setUseCamera(false);
                  }}
                >
                  {m.name}
                </button>
              ))}
            </div>
          )}

          <div className="scanner-actions">
            <button
              id="use-demo-qr-btn"
              type="button"
              className="oled-primary-cta"
              onClick={() =>
                onQuickDemo ? onQuickDemo(featuredMerchant) : handleScanPreset(featuredMerchant)
              }
            >
              <QrCode size={18} />
              <span>Scan &amp; Pay {featuredMerchant.name}</span>
            </button>
          </div>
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
                placeholder="e.g. rohan@upi or phone@okaxis"
                value={customUpi}
                onChange={(e) => setCustomUpi(e.target.value)}
                required
                className="oled-text-input"
              />
              <span className="helper-text">@mock is added automatically if omitted</span>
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
