import React, { useRef, useEffect, useState, useCallback } from 'react';

interface ImageCropModalProps {
  imageUrl: string;
  onClose: () => void;
  onCropComplete: (croppedImageUrl: string) => void;
}

const CROP_HANDLE_SIZE = 10;
const MIN_CROP_SIZE = 20;

type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'n' | 's' | 'w' | 'e';
type InteractionType = 'move' | 'resize' | null;

interface CropBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const ImageCropModal: React.FC<ImageCropModalProps> = ({ imageUrl, onClose, onCropComplete }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  
  const cropBoundsRef = useRef<CropBounds>({ left: 0, top: 0, right: 0, bottom: 0 });
  const interactionRef = useRef<{
    type: InteractionType;
    handle: Handle | null;
    startX: number;
    startY: number;
    startBounds: CropBounds;
  }>({ type: null, handle: null, startX: 0, startY: 0, startBounds: { left: 0, top: 0, right: 0, bottom: 0 } });

  const [cursor, setCursor] = useState('crosshair');

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const image = imageRef.current;
    const bounds = cropBoundsRef.current;

    if (!canvas || !ctx || !image || !bounds) return;

    const width = bounds.right - bounds.left;
    const height = bounds.bottom - bounds.top;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(bounds.left, bounds.top, width, height);
    ctx.clip('nonzero');
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    ctx.restore();
    
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(bounds.left, bounds.top, width, height);
    
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    const handles = [
        { x: bounds.left, y: bounds.top }, { x: bounds.right, y: bounds.top },
        { x: bounds.left, y: bounds.bottom }, { x: bounds.right, y: bounds.bottom },
        { x: bounds.left + width / 2, y: bounds.top }, { x: bounds.left + width / 2, y: bounds.bottom },
        { x: bounds.left, y: bounds.top + height / 2 }, { x: bounds.right, y: bounds.top + height / 2 },
    ];
    handles.forEach(handle => {
        ctx.strokeRect(handle.x - CROP_HANDLE_SIZE / 2, handle.y - CROP_HANDLE_SIZE / 2, CROP_HANDLE_SIZE, CROP_HANDLE_SIZE);
        ctx.fillRect(handle.x - CROP_HANDLE_SIZE / 2, handle.y - CROP_HANDLE_SIZE / 2, CROP_HANDLE_SIZE, CROP_HANDLE_SIZE);
    });
  }, []);

  useEffect(() => {
    const image = new Image();
    image.src = imageUrl;
    image.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const MAX_WIDTH = window.innerWidth * 0.8;
      const MAX_HEIGHT = window.innerHeight * 0.7;
      let { width, height } = image;

      const ratio = Math.min(MAX_WIDTH / width, MAX_HEIGHT / height);
      width *= ratio;
      height *= ratio;

      canvas.width = width;
      canvas.height = height;
      imageRef.current = image;

      const initialWidth = Math.max(MIN_CROP_SIZE * 2, width * 0.5);
      const initialHeight = Math.max(MIN_CROP_SIZE * 2, height * 0.5);
      const left = (width - initialWidth) / 2;
      const top = (height - initialHeight) / 2;
      
      const initialBounds = { left, top, right: left + initialWidth, bottom: top + initialHeight };
      cropBoundsRef.current = initialBounds;
      requestAnimationFrame(draw);
    };
  }, [imageUrl, draw]);

  const getCanvasCoordinates = (e: MouseEvent | React.MouseEvent): { x: number; y: number } => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!interactionRef.current.type) return;
    e.preventDefault();

    const { type, handle, startX, startY, startBounds } = interactionRef.current;
    const { x, y } = getCanvasCoordinates(e);
    const canvas = canvasRef.current!;
    const dx = x - startX;
    const dy = y - startY;

    let { left, top, right, bottom } = startBounds;
    const startWidth = startBounds.right - startBounds.left;
    const startHeight = startBounds.bottom - startBounds.top;

    if (type === 'move') {
      left = Math.max(0, Math.min(startBounds.left + dx, canvas.width - startWidth));
      top = Math.max(0, Math.min(startBounds.top + dy, canvas.height - startHeight));
      right = left + startWidth;
      bottom = top + startHeight;
    } else if (type === 'resize' && handle) {
      if (handle.includes('e')) right = Math.min(canvas.width, Math.max(left + MIN_CROP_SIZE, startBounds.right + dx));
      if (handle.includes('w')) left = Math.max(0, Math.min(right - MIN_CROP_SIZE, startBounds.left + dx));
      if (handle.includes('s')) bottom = Math.min(canvas.height, Math.max(top + MIN_CROP_SIZE, startBounds.bottom + dy));
      if (handle.includes('n')) top = Math.max(0, Math.min(bottom - MIN_CROP_SIZE, startBounds.top + dy));
    }
    
    cropBoundsRef.current = { left, top, right, bottom };
    requestAnimationFrame(draw);
  }, [draw]);

  const handleMouseUp = useCallback(() => {
    window.removeEventListener('mousemove', handleMouseMove);
    window.removeEventListener('mouseup', handleMouseUp);
    interactionRef.current.type = null;
  }, [handleMouseMove]);

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.preventDefault();

    const { x, y } = getCanvasCoordinates(e);
    const bounds = cropBoundsRef.current;
    const { left, top, right, bottom } = bounds;
    const hitArea = CROP_HANDLE_SIZE;

    let interactionType: InteractionType = null;
    let handle: Handle | null = null;
    
    if (x > left - hitArea && x < left + hitArea && y > top - hitArea && y < top + hitArea) { interactionType = 'resize'; handle = 'nw'; }
    else if (x > right - hitArea && x < right + hitArea && y > top - hitArea && y < top + hitArea) { interactionType = 'resize'; handle = 'ne'; }
    else if (x > left - hitArea && x < left + hitArea && y > bottom - hitArea && y < bottom + hitArea) { interactionType = 'resize'; handle = 'sw'; }
    else if (x > right - hitArea && x < right + hitArea && y > bottom - hitArea && y < bottom + hitArea) { interactionType = 'resize'; handle = 'se'; }
    else if (x > left + hitArea && x < right - hitArea && y > top - hitArea && y < top + hitArea) { interactionType = 'resize'; handle = 'n'; }
    else if (x > left + hitArea && x < right - hitArea && y > bottom - hitArea && y < bottom + hitArea) { interactionType = 'resize'; handle = 's'; }
    else if (x > left - hitArea && x < left + hitArea && y > top + hitArea && y < bottom - hitArea) { interactionType = 'resize'; handle = 'w'; }
    else if (x > right - hitArea && x < right + hitArea && y > top + hitArea && y < bottom - hitArea) { interactionType = 'resize'; handle = 'e'; }
    else if (x > left && x < right && y > top && y < bottom) { interactionType = 'move'; }

    if (interactionType) {
        interactionRef.current = { type: interactionType, handle, startX: x, startY: y, startBounds: { ...bounds } };
        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);
    }
  };
  
  const handleMouseMoveForCursor = (e: React.MouseEvent) => {
      if (interactionRef.current.type) return;
      const { x, y } = getCanvasCoordinates(e);
      const bounds = cropBoundsRef.current;
      const { left, top, right, bottom } = bounds;
      const hitArea = CROP_HANDLE_SIZE;
      
      if ((x > left - hitArea && x < left + hitArea && y > top - hitArea && y < top + hitArea) || (x > right - hitArea && x < right + hitArea && y > bottom - hitArea && y < bottom + hitArea)) setCursor('nwse-resize');
      else if ((x > right - hitArea && x < right + hitArea && y > top - hitArea && y < top + hitArea) || (x > left - hitArea && x < left + hitArea && y > bottom - hitArea && y < bottom + hitArea)) setCursor('nesw-resize');
      else if (x > left + hitArea && x < right - hitArea && (y > top - hitArea && y < top + hitArea || y > bottom - hitArea && y < bottom + hitArea)) setCursor('ns-resize');
      else if (y > top + hitArea && y < bottom - hitArea && (x > left - hitArea && x < left + hitArea || x > right - hitArea && x < right + hitArea)) setCursor('ew-resize');
      else if (x > left && x < right && y > top && y < bottom) setCursor('move');
      else setCursor('crosshair');
  };

  const handleFinalCrop = () => {
    const image = imageRef.current;
    const canvas = canvasRef.current;
    const bounds = cropBoundsRef.current;
    if (!image || !canvas || !bounds) return;

    const scaleX = image.naturalWidth / canvas.width;
    const scaleY = image.naturalHeight / canvas.height;

    const cropWidth = bounds.right - bounds.left;
    const cropHeight = bounds.bottom - bounds.top;

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = cropWidth * scaleX;
    tempCanvas.height = cropHeight * scaleY;
    const ctx = tempCanvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(
      image,
      bounds.left * scaleX, bounds.top * scaleY,
      cropWidth * scaleX, cropHeight * scaleY,
      0, 0, tempCanvas.width, tempCanvas.height
    );

    onCropComplete(tempCanvas.toDataURL('image/png'));
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4" onMouseDown={(e) => e.stopPropagation()}>
      <div className="bg-gray-800 rounded-lg p-6 w-auto max-w-full max-h-full shadow-xl flex flex-col items-center">
        <h3 className="text-xl font-bold mb-4">Cắt xén hình ảnh</h3>
        <div 
          className="relative"
          style={{ cursor: cursor }}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMoveForCursor}
        >
          <canvas ref={canvasRef} className="max-w-full max-h-[70vh] rounded-md bg-gray-900"></canvas>
        </div>
        <div className="mt-4 flex justify-end gap-2 w-full">
          <button type="button" onClick={onClose} className="bg-gray-600 hover:bg-gray-700 text-white py-2 px-4 rounded-md">
            Hủy
          </button>
          <button type="button" onClick={handleFinalCrop} className="bg-indigo-600 hover:bg-indigo-700 text-white py-2 px-4 rounded-md">
            Áp dụng
          </button>
        </div>
      </div>
    </div>
  );
};

export default ImageCropModal;