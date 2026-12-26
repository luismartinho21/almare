import React, { useEffect, useRef, useState } from 'react';
import { Eraser, PenLine } from 'lucide-react';

interface SignaturePadProps {
  isBeauty: boolean;
  onChange: (dataUrl: string | null) => void;
}

export const SignaturePad: React.FC<SignaturePadProps> = ({ isBeauty, onChange }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDrawingRef = useRef(false);
  const [hasSignature, setHasSignature] = useState(false);

  const setupCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (rect.width === 0) return;

    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(dpr, dpr);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = 2.6;
    ctx.strokeStyle = isBeauty ? '#111827' : '#F8FAFC';
  };

  useEffect(() => {
    setupCanvas();
    const handleResize = () => {
      if (!hasSignature) setupCanvas();
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBeauty]);

  const getPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.setPointerCapture(e.pointerId);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.strokeStyle = isBeauty ? '#111827' : '#F8FAFC';
    const { x, y } = getPoint(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + 0.1, y + 0.1);
    ctx.stroke();
    isDrawingRef.current = true;
    if (!hasSignature) setHasSignature(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const { x, y } = getPoint(e);
    ctx.lineTo(x, y);
    ctx.stroke();
  };

  const finishStroke = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
      // Export clean white-background PNG for PDF/Light/Dark universal readability
      const exportCanvas = document.createElement('canvas');
      exportCanvas.width = canvas.width;
      exportCanvas.height = canvas.height;
      const ectx = exportCanvas.getContext('2d');
      if (ectx) {
        if (!isBeauty) {
          // Invert light stroke onto white background for clean archival PDF
          ectx.fillStyle = '#FFFFFF';
          ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
          ectx.filter = 'invert(1)';
          ectx.drawImage(canvas, 0, 0);
          ectx.filter = 'none';
        } else {
          ectx.fillStyle = '#FFFFFF';
          ectx.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
          ectx.drawImage(canvas, 0, 0);
        }
        onChange(exportCanvas.toDataURL('image/png'));
      } else {
        onChange(canvas.toDataURL('image/png'));
      }
    }
  };

  const handleClear = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
    }
    setHasSignature(false);
    onChange(null);
    setupCanvas();
  };

  return (
    <div className="sig-wrapper">
      <div className="sig-top-bar">
        <span className="sig-hint">
          <PenLine size={15} /> Assine no quadro abaixo com o dedo ou caneta:
        </span>
        <button type="button" className="sig-clear-btn" onClick={handleClear}>
          <Eraser size={14} /> Limpar Assinatura
        </button>
      </div>

      <div className={`sig-canvas-box ${isBeauty ? 'beauty' : 'barber'}`}>
        <canvas
          ref={canvasRef}
          className="sig-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishStroke}
          onPointerCancel={finishStroke}
        />
        {!hasSignature && (
          <div className="sig-placeholder">Assine aqui para autorizar</div>
        )}
      </div>
    </div>
  );
};
