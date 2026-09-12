import React, { useState, useEffect, useRef } from 'react';
import { 
  QrCode, 
  Camera, 
  Zap, 
  Upload, 
  Sparkles, 
  ShieldCheck, 
  CheckCircle2, 
  Store, 
  Coffee, 
  BookOpen, 
  Cpu, 
  Award,
  ArrowRight,
  Info
} from 'lucide-react';
import { DEMO_MERCHANTS } from '../utils/mockData';
import { soundFx } from '../utils/audio';
import DemoDisclaimerBadge from './DemoDisclaimerBadge';

export default function QRScanner({ onSelectMerchant, onQuickDemo }) {
  const [activeTab, setActiveTab] = useState('scan'); // 'scan', 'merchants', 'custom'
  const [isScanning, setIsScanning] = useState(true);
  const [customName, setCustomName] = useState('');
  const [customUpi, setCustomUpi] = useState('');
  const [useCamera, setUseCamera] = useState(false);
  const [cameraError, setCameraError] = useState(null);
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  // Initialize camera if user chooses real camera
  useEffect(() => {
    if (useCamera) {
      navigator.mediaDevices?.getUserMedia({ video: { facingMode: 'environment' } })
        .then((stream) => {
          streamRef.current = stream;
          if (videoRef.current) {
            videoRef.current.srcObject = stream;
          }
          setCameraError(null);
        })
        .catch((err) => {
          console.warn('Camera access unavailable:', err);
          setCameraError('Camera access not available or permission denied. Using high-fidelity scanner simulation.');
          setUseCamera(false);
        });
    } else {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
    }

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
      }
    };
  }, [useCamera]);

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
      category: 'Custom Demo Merchant',
      verified: true,
      avatarBg: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
      badgeColor: '#3b82f6',
      initial: customName.trim().charAt(0).toUpperCase(),
      defaultAmount: 500,
      note: 'Demo payment'
    };

    soundFx.playScanBeep();
    onSelectMerchant(customMerchant);
  };

  // Helper icons for preset categories
  const getCategoryIcon = (id) => {
    switch (id) {
      case 'catering': return <Store size={18} />;
      case 'cafeteria': return <Coffee size={18} />;
      case 'bookstore': return <BookOpen size={18} />;
      case 'labsupplies': return <Cpu size={18} />;
      case 'techfest': return <Award size={18} />;
      default: return <Store size={18} />;
    }
  };

  return (
    <div className="scanner-container">
      {/* Top Demo Disclaimer */}
      <DemoDisclaimerBadge compact={true} />

      {/* Navigation Tabs */}
      <div className="scanner-tabs">
        <button 
          className={`tab-btn ${activeTab === 'scan' ? 'active' : ''}`}
          onClick={() => setActiveTab('scan')}
        >
          <Camera size={16} />
          <span>QR Scanner</span>
        </button>
        <button 
          className={`tab-btn ${activeTab === 'merchants' ? 'active' : ''}`}
          onClick={() => setActiveTab('merchants')}
        >
          <Store size={16} />
          <span>Demo Merchants</span>
        </button>
        <button 
          className={`tab-btn ${activeTab === 'custom' ? 'active' : ''}`}
          onClick={() => setActiveTab('custom')}
        >
          <QrCode size={16} />
          <span>Custom QR</span>
        </button>
      </div>

      {activeTab === 'scan' && (
        <div className="scanner-view-wrapper">
          {/* Main Viewfinder Frame */}
          <div className="viewfinder-box">
            {useCamera ? (
              <video 
                ref={videoRef} 
                autoPlay 
                playsInline 
                className="camera-video-stream"
              />
            ) : (
              <div className="simulated-camera-bg">
                <div className="qr-mock-code-card">
                  <div className="qr-svg-wrapper">
                    {/* High-fidelity Vector QR Code for Catering Events Demo */}
                    <svg viewBox="0 0 100 100" className="demo-qr-svg">
                      {/* Outer Frame */}
                      <rect width="100" height="100" fill="#ffffff" rx="8" />
                      {/* Top-Left Finder */}
                      <rect x="10" y="10" width="24" height="24" fill="#1e293b" rx="4" />
                      <rect x="14" y="14" width="16" height="16" fill="#ffffff" rx="2" />
                      <rect x="18" y="18" width="8" height="8" fill="#10b981" rx="1" />
                      
                      {/* Top-Right Finder */}
                      <rect x="66" y="10" width="24" height="24" fill="#1e293b" rx="4" />
                      <rect x="70" y="14" width="16" height="16" fill="#ffffff" rx="2" />
                      <rect x="74" y="18" width="8" height="8" fill="#10b981" rx="1" />
                      
                      {/* Bottom-Left Finder */}
                      <rect x="10" y="66" width="24" height="24" fill="#1e293b" rx="4" />
                      <rect x="14" y="70" width="16" height="16" fill="#ffffff" rx="2" />
                      <rect x="18" y="74" width="8" height="8" fill="#10b981" rx="1" />
                      
                      {/* Data dots pattern */}
                      <rect x="40" y="12" width="6" height="6" fill="#1e293b" />
                      <rect x="50" y="12" width="6" height="6" fill="#1e293b" />
                      <rect x="42" y="24" width="6" height="6" fill="#1e293b" />
                      <rect x="52" y="24" width="6" height="6" fill="#1e293b" />
                      <rect x="12" y="42" width="6" height="6" fill="#1e293b" />
                      <rect x="24" y="42" width="6" height="6" fill="#1e293b" />
                      <rect x="12" y="52" width="6" height="6" fill="#1e293b" />
                      <rect x="24" y="52" width="6" height="6" fill="#1e293b" />
                      <rect x="38" y="38" width="24" height="24" fill="#0f172a" rx="4" />
                      <circle cx="50" cy="50" r="7" fill="#10b981" />
                      <rect x="68" y="42" width="6" height="6" fill="#1e293b" />
                      <rect x="80" y="42" width="6" height="6" fill="#1e293b" />
                      <rect x="72" y="54" width="6" height="6" fill="#1e293b" />
                      <rect x="40" y="70" width="6" height="6" fill="#1e293b" />
                      <rect x="52" y="70" width="6" height="6" fill="#1e293b" />
                      <rect x="44" y="82" width="6" height="6" fill="#1e293b" />
                      <rect x="70" y="74" width="6" height="6" fill="#1e293b" />
                      <rect x="82" y="82" width="6" height="6" fill="#1e293b" />
                    </svg>
                  </div>
                  <div className="qr-preview-badge">
                    <span className="qr-label-name">Catering Events Demo</span>
                    <span className="qr-label-upi">cateringdemo@mock</span>
                  </div>
                </div>
              </div>
            )}

            {/* Corner Targeting Brackets */}
            <div className="corner-bracket top-left"></div>
            <div className="corner-bracket top-right"></div>
            <div className="corner-bracket bottom-left"></div>
            <div className="corner-bracket bottom-right"></div>

            {/* Glowing Laser Scan Bar */}
            <div className="scanning-laser"></div>
          </div>

          <p className="scanner-instruction">
            Align QR code within the frame or use instant one-click demo
          </p>

          {/* Quick Action Buttons */}
          <div className="scanner-actions">
            {/* Primary Action Button: "Use Demo QR" */}
            <button 
              id="use-demo-qr-btn"
              className="btn btn-primary btn-glow"
              onClick={onQuickDemo}
            >
              <Sparkles size={18} />
              <span>Use Demo QR (Catering Events)</span>
            </button>

            <div className="action-row">
              <button 
                className="btn btn-secondary"
                onClick={() => setUseCamera(!useCamera)}
              >
                <Camera size={16} />
                <span>{useCamera ? 'Use Mock View' : 'Open Camera'}</span>
              </button>

              <button 
                className="btn btn-secondary"
                onClick={() => handleScanPreset(DEMO_MERCHANTS[0])}
              >
                <Zap size={16} />
                <span>Simulate Scan</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'merchants' && (
        <div className="preset-merchants-list">
          <div className="section-header">
            <h3>Select a Demo Merchant</h3>
            <p>Click any simulated recipient to start demo payment</p>
          </div>

          <div className="merchants-grid">
            {DEMO_MERCHANTS.map((merchant) => (
              <div 
                key={merchant.id}
                className="merchant-card"
                onClick={() => handleScanPreset(merchant)}
                role="button"
                tabIndex={0}
              >
                <div 
                  className="merchant-avatar"
                  style={{ background: merchant.avatarBg }}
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
                <div className="merchant-arrow">
                  <ArrowRight size={18} />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {activeTab === 'custom' && (
        <div className="custom-qr-wrapper">
          <div className="section-header">
            <h3>Create Custom Mock QR</h3>
            <p>Enter any receiver name and demo UPI handle to simulate</p>
          </div>

          <form onSubmit={handleCustomSubmit} className="custom-merchant-form">
            <div className="form-group">
              <label>Receiver Name</label>
              <input 
                type="text" 
                placeholder="e.g. Project Lab Assistant" 
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                required
                className="form-input"
              />
            </div>

            <div className="form-group">
              <label>Demo UPI ID</label>
              <div className="input-with-affix">
                <input 
                  type="text" 
                  placeholder="e.g. labdemo@mock" 
                  value={customUpi}
                  onChange={(e) => setCustomUpi(e.target.value)}
                  required
                  className="form-input"
                />
              </div>
              <span className="helper-text">Suffix @mock will be added automatically if omitted</span>
            </div>

            <button 
              type="submit" 
              className="btn btn-primary"
              disabled={!customName.trim() || !customUpi.trim()}
            >
              <QrCode size={18} />
              <span>Generate & Pay to Mock UPI</span>
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
