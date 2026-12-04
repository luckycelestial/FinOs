import React, { useState, useEffect, useRef, useCallback } from 'react';
import jsQR from 'jsqr';
import { QrCode, ImagePlus, ArrowLeft } from 'lucide-react';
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
  const [useCamera, setUseCamera] = useState(true);
  const [cameraError, setCameraError] = useState(null);
  const [scanStatus, setScanStatus] = useState('Point camera at any UPI QR code');
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const canvasRef = useRef(null);
  const fileInputRef = useRef(null);
  const scanLockRef = useRef(false);

  const featuredMerchant = merchants[0] || DEMO_MERCHANTS[0];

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

  // Open rear camera by default & decode QR frames continuously
  useEffect(() => {
    if (!useCamera) {
      stopCameraStream();
      scanLockRef.current = false;
      return undefined;
    }

    let cancelled = false;
    let scanTimer = null;
    scanLockRef.current = false;
    setCameraError(null);
    setScanStatus('Point camera at any UPI QR code');

    const detector =
      typeof window !== 'undefined' && 'BarcodeDetector' in window
        ? new window.BarcodeDetector({ formats: ['qr_code'] })
        : null;

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Camera unavailable — tap Mock QR or Upload QR below');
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
          setCameraError('Camera unavailable — tap Mock QR or Upload QR below');
          setUseCamera(false);
        }
      });

    return () => {
      cancelled = true;
      if (scanTimer) clearInterval(scanTimer);
      stopCameraStream();
    };
  }, [useCamera, handleDecodedPayload, stopCameraStream]);

  // Decode UPI QR from uploaded gallery image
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
      </div>

      {/* Auto-Opened Camera Viewfinder (with Real QR Fallback if Camera Unavailable) */}
      <div className="scanner-view-wrapper" style={{ flex: 1, justifyContent: 'space-between' }}>
        <div className="oled-viewfinder-box" style={{ flex: 1, maxHeight: '380px' }}>
          {useCamera ? (
            <video ref={videoRef} autoPlay playsInline muted className="camera-video-stream" />
          ) : (
            <div className="oled-qr-stage">
              <div className="oled-real-qr-frame">
                <RealQrCode
                  upiId={featuredMerchant.upiId}
                  name={featuredMerchant.name}
                  amount={featuredMerchant.defaultAmount}
                  size={172}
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

        <p className="scanner-instruction">{cameraError || scanStatus}</p>

        {/* Exactly 2 Bottom Buttons: Mock QR > Merchant, Upload QR */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
          <button
            id="use-demo-qr-btn"
            type="button"
            className="oled-primary-cta"
            onClick={() => {
              stopCameraStream();
              soundFx.playScanBeep();
              if (onQuickDemo) onQuickDemo(featuredMerchant);
              else onSelectMerchant(featuredMerchant);
            }}
          >
            <QrCode size={18} />
            <span>Mock QR &gt; {featuredMerchant.name}</span>
          </button>

          <button
            type="button"
            className="oled-secondary-cta"
            onClick={() => fileInputRef.current?.click()}
          >
            <ImagePlus size={17} />
            <span>Upload QR</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleImageUpload}
            style={{ display: 'none' }}
          />
        </div>
      </div>
    </div>
  );
}
