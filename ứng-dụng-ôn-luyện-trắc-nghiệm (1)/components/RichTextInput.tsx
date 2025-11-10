import React, { useRef, useState, useEffect } from 'react';
// FIX: Added ImageIcon to the import list.
import { BoldIcon, ItalicIcon, UnderlineIcon, SuperscriptIcon, SubscriptIcon, TextColorIcon, HighlightIcon, UploadIcon, XIcon, CropIcon, MusicNoteIcon, ImageIcon } from './Icons';
import ImageCropModal from './ImageCropModal'; // Assuming this can be imported

interface RichTextInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

const paletteColors = [
  '#000000', '#444444', '#666666', '#999999', '#CCCCCC', '#EEEEEE', '#FFFFFF', '#ef4444', 
  '#f97316', '#facc15', '#22c55e', '#22d3ee', '#3b82f6', '#8b5cf6', '#ec4899', '#f43f5e',
  '#fca5a5', '#fdba74', '#fde047', '#86efac', '#67e8f9', '#93c5fd', '#c4b5fd', '#f9a8d4',
  '#e11d48', '#d97706', '#ca8a04', '#16a34a', '#0891b2', '#2563eb', '#7c3aed', '#db2777',
  '#7f1d1d', '#7c2d12', '#713f12', '#14532d', '#164e63', '#1e3a8a', '#5b21b6', '#86198f'
];

const ColorPalette: React.FC<{ onSelectColor: (color: string) => void }> = ({ onSelectColor }) => (
    <div className="absolute top-full left-0 mt-1 bg-gray-800 border border-gray-600 rounded-md p-2 grid grid-cols-8 gap-1 z-10 w-[228px] shadow-lg">
        {paletteColors.map(color => (
            <button
                key={color}
                type="button"
                onMouseDown={e => e.preventDefault()}
                onClick={() => onSelectColor(color)}
                className="w-6 h-6 rounded-sm border border-gray-900 hover:scale-125 hover:border-white transition-transform"
                style={{ backgroundColor: color }}
                aria-label={`Color ${color}`}
            />
        ))}
    </div>
);


const RichTextInput: React.FC<RichTextInputProps> = ({ label, value, onChange }) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const [activeFormats, setActiveFormats] = useState({
    bold: false,
    italic: false,
    underline: false,
    superscript: false,
    subscript: false,
  });
  const [isTextColorPaletteOpen, setIsTextColorPaletteOpen] = useState(false);
  const [isHighlightColorPaletteOpen, setIsHighlightColorPaletteOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [isAudioUploadModalOpen, setIsAudioUploadModalOpen] = useState(false);
  const audioFileInputRef = useRef<HTMLInputElement>(null);
  
  const paletteContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.execCommand('styleWithCSS', false, 'true');
  }, []);

  useEffect(() => {
    if (editorRef.current && value !== editorRef.current.innerHTML) {
      editorRef.current.innerHTML = value;
    }
  }, [value]);

  const updateActiveFormats = () => {
    setActiveFormats({
      bold: document.queryCommandState('bold'),
      italic: document.queryCommandState('italic'),
      underline: document.queryCommandState('underline'),
      superscript: document.queryCommandState('superscript'),
      subscript: document.queryCommandState('subscript'),
    });
  };

  useEffect(() => {
    const handleSelectionChange = () => {
      if (document.activeElement === editorRef.current) {
        updateActiveFormats();
      }
    };
     const handleClickOutside = (event: MouseEvent) => {
        if (paletteContainerRef.current && !paletteContainerRef.current.contains(event.target as Node)) {
            setIsTextColorPaletteOpen(false);
            setIsHighlightColorPaletteOpen(false);
        }
    };

    document.addEventListener('selectionchange', handleSelectionChange);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('selectionchange', handleSelectionChange);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  const applyStyle = (command: string, commandValue: string | null = null) => {
    if (editorRef.current) {
      editorRef.current.focus();
      document.execCommand(command, false, commandValue || undefined);
      
      const event = new Event('input', { bubbles: true, cancelable: true });
      editorRef.current.dispatchEvent(event);
      updateActiveFormats();
    }
  };
  
  const handleInput = (e: React.FormEvent<HTMLDivElement>) => {
      onChange(e.currentTarget.innerHTML);
  };

  const handleImageSelected = (file: File | Blob | null) => {
    if (!file || !file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
      alert('Vui lòng chọn tệp hình ảnh hợp lệ (tối đa 2MB).');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      setOriginalImageUrl(reader.result as string);
      setIsUploadModalOpen(false);
      setIsCropModalOpen(true);
      setImageUrlInput('');
    };
    reader.readAsDataURL(file);
  };
  
  const handleUrlUpload = async () => {
    if (!imageUrlInput.trim()) return;
    setIsUrlLoading(true);
    try {
      const response = await fetch(imageUrlInput);
      const blob = await response.blob();
      handleImageSelected(blob);
    } catch (error) {
      alert('Không thể tải ảnh từ URL. Vui lòng kiểm tra lại link hoặc tải ảnh lên thủ công.');
    } finally {
      setIsUrlLoading(false);
    }
  };

  const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    // Priority 1: Handle direct image paste (e.g., from screenshot tool)
    const items = event.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
            const file = items[i].getAsFile();
            if (file) {
                event.preventDefault();
                handleImageSelected(file); // This converts to a portable data URL
                return;
            }
        }
    }

    // Priority 2: Handle HTML content
    const pastedHtml = event.clipboardData.getData('text/html');

    if (pastedHtml) {
        event.preventDefault();

        // Create a temporary, disconnected DOM element to parse the HTML
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = pastedHtml;

        // Find all images within the pasted content
        const images = tempDiv.querySelectorAll('img');
        
        images.forEach(img => {
            const src = img.getAttribute('src');
            if (src && (src.startsWith('blob:') || src.startsWith('file:'))) {
                // This is a non-portable image. Replace it with a warning message.
                const warningSpan = document.createElement('span');
                warningSpan.style.color = '#fca5a5'; // Tailwind's red-300
                warningSpan.style.fontStyle = 'italic';
                warningSpan.textContent = '[Ảnh cục bộ đã bị xóa - vui lòng sử dụng nút "Chèn hình ảnh" để tải ảnh lên]';
                
                // Replace the img tag with the warning span
                img.parentNode?.replaceChild(warningSpan, img);
            }
        });

        // Now, let's also sanitize any background images in inline styles
        const allElements = tempDiv.querySelectorAll('*');
        allElements.forEach(el => {
            const htmlEl = el as HTMLElement;
            if (htmlEl.style?.backgroundImage.includes('blob:') || htmlEl.style?.backgroundImage.includes('file:')) {
                htmlEl.style.backgroundImage = 'none';
            }
        });

        const sanitizedHtml = tempDiv.innerHTML;

        // Insert the cleaned HTML.
        document.execCommand('insertHTML', false, sanitizedHtml);

        // Manually trigger the onInput handler because we prevented default
        if (editorRef.current) {
            onChange(editorRef.current.innerHTML);
        }
        return;
    }

    // Priority 3: Fallback to plain text if no image or HTML is found
    const pastedText = event.clipboardData.getData('text/plain');
    if (pastedText) {
        event.preventDefault();
        document.execCommand('insertText', false, pastedText);
        // Manually trigger onInput after execCommand
        if (editorRef.current) {
            onChange(editorRef.current.innerHTML);
        }
    }
  };

  const handleCropComplete = (croppedImageUrl: string) => {
    applyStyle('insertHTML', `<img src="${croppedImageUrl}" style="max-width: 90%; height: auto; border-radius: 4px; margin: 4px auto; display: block;" alt="image"/>`);
    setIsCropModalOpen(false);
    setOriginalImageUrl(null);
  };

  const handleAudioSelected = (file: File | null) => {
    if (!file || !file.type.startsWith('audio/') || file.size > 5 * 1024 * 1024) { // 5MB limit for audio
      alert('Vui lòng chọn tệp âm thanh hợp lệ (tối đa 5MB).');
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      const audioDataUrl = reader.result as string;
      applyStyle('insertHTML', `<audio controls src="${audioDataUrl}" style="max-width: 100%; height: 40px;"></audio>`);
      setIsAudioUploadModalOpen(false);
    };
    reader.readAsDataURL(file);
  };

  const getButtonClass = (isActive: boolean) => {
    return `p-2 rounded hover:bg-gray-600 ${isActive ? 'bg-indigo-600 text-white' : ''}`;
  };

  return (
    <>
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
      <div className="bg-gray-700 border border-gray-600 rounded-md">
        <div ref={paletteContainerRef} className="flex items-center p-1 border-b border-gray-600 flex-wrap relative">
          <button type="button" title="Bold" onMouseDown={e => e.preventDefault()} onClick={() => applyStyle('bold')} className={getButtonClass(activeFormats.bold)}><BoldIcon /></button>
          <button type="button" title="Italic" onMouseDown={e => e.preventDefault()} onClick={() => applyStyle('italic')} className={getButtonClass(activeFormats.italic)}><ItalicIcon /></button>
          <button type="button" title="Underline" onMouseDown={e => e.preventDefault()} onClick={() => applyStyle('underline')} className={getButtonClass(activeFormats.underline)}><UnderlineIcon /></button>
          <button type="button" title="Superscript" onMouseDown={e => e.preventDefault()} onClick={() => applyStyle('superscript')} className={getButtonClass(activeFormats.superscript)}><SuperscriptIcon /></button>
          <button type="button" title="Subscript" onMouseDown={e => e.preventDefault()} onClick={() => applyStyle('subscript')} className={getButtonClass(activeFormats.subscript)}><SubscriptIcon /></button>
          
          <div className="relative">
            <button type="button" title="Text Color" onMouseDown={e => e.preventDefault()} onClick={() => { setIsTextColorPaletteOpen(p => !p); setIsHighlightColorPaletteOpen(false); }} className="p-2 rounded hover:bg-gray-600"><TextColorIcon /></button>
            {isTextColorPaletteOpen && <ColorPalette onSelectColor={(color) => { applyStyle('foreColor', color); setIsTextColorPaletteOpen(false); }} />}
          </div>
          
          <div className="relative">
            <button type="button" title="Highlight" onMouseDown={e => e.preventDefault()} onClick={() => { setIsHighlightColorPaletteOpen(p => !p); setIsTextColorPaletteOpen(false); }} className="p-2 rounded hover:bg-gray-600"><HighlightIcon className="h-5 w-5" /></button>
            {isHighlightColorPaletteOpen && <ColorPalette onSelectColor={(color) => { applyStyle('backColor', color); setIsHighlightColorPaletteOpen(false); }} />}
          </div>
           <div className="relative">
            <button type="button" title="Chèn hình ảnh" onMouseDown={e => e.preventDefault()} onClick={() => setIsUploadModalOpen(true)} className="p-2 rounded hover:bg-gray-600"><ImageIcon /></button>
          </div>
          <div className="relative">
            <button type="button" title="Chèn âm thanh" onMouseDown={e => e.preventDefault()} onClick={() => setIsAudioUploadModalOpen(true)} className="p-2 rounded hover:bg-gray-600"><MusicNoteIcon /></button>
          </div>
        </div>
        <div
          ref={editorRef}
          contentEditable={true}
          onInput={handleInput}
          onPaste={handlePaste}
          onFocus={updateActiveFormats}
          onKeyUp={updateActiveFormats}
          onMouseUp={updateActiveFormats}
          style={{ minHeight: '8rem' }}
          className="w-full bg-gray-700 p-3 text-sm focus:outline-none"
        />
      </div>
      {value.replace(/<[^>]*>?/gm, '').trim() && (
        <div className="mt-2 p-3 bg-gray-900/50 rounded-md border border-gray-700 min-h-[4rem]">
          <h4 className="text-xs font-semibold text-gray-400 mb-2">Xem trước</h4>
          <div dangerouslySetInnerHTML={{ __html: value }} />
        </div>
      )}
    </div>

    {isUploadModalOpen && (
      <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4">
        <div className="bg-gray-800 p-6 rounded-lg w-full max-w-lg space-y-4" onPaste={handlePaste}>
          <div className="flex justify-between items-center">
              <h3 className="font-bold text-lg">Chèn hình ảnh</h3>
              <button onClick={() => setIsUploadModalOpen(false)} className="p-1 rounded-full hover:bg-gray-700"><XIcon /></button>
          </div>
          <div className="bg-gray-900/50 p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer hover:border-indigo-500 transition-colors" onClick={() => fileInputRef.current?.click()}>
              <p className="font-semibold">Dán ảnh (Ctrl+V) hoặc nhấp để chọn tệp</p>
          </div>
          <input type="file" ref={fileInputRef} onChange={(e) => handleImageSelected(e.target.files?.[0] || null)} className="hidden" accept="image/*" />
          <div className="flex items-center gap-4"><hr className="flex-grow border-gray-600"/><span className="text-gray-500 text-sm">HOẶC</span><hr className="flex-grow border-gray-600"/></div>
          <div>
              <label className="block text-sm font-medium text-gray-300 mb-1">Dán link ảnh vào đây</label>
              <div className="flex gap-2">
                  <input type="url" value={imageUrlInput} onChange={(e) => setImageUrlInput(e.target.value)} placeholder="https://..." className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2" />
                  <button onClick={handleUrlUpload} disabled={isUrlLoading} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500 shrink-0">{isUrlLoading ? '...' : 'Tải'}</button>
              </div>
          </div>
        </div>
      </div>
    )}

    {isAudioUploadModalOpen && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4">
            <div className="bg-gray-800 p-6 rounded-lg w-full max-w-lg space-y-4">
                <div className="flex justify-between items-center">
                    <h3 className="font-bold text-lg">Chèn âm thanh</h3>
                    <button onClick={() => setIsAudioUploadModalOpen(false)} className="p-1 rounded-full hover:bg-gray-700"><XIcon /></button>
                </div>
                <div className="bg-gray-900/50 p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer hover:border-indigo-500 transition-colors" onClick={() => audioFileInputRef.current?.click()}>
                    <p className="font-semibold">Nhấp để chọn tệp âm thanh</p>
                    <p className="text-sm text-gray-400 mt-1">Hỗ trợ MP3, WAV, OGG, ... Tối đa 5MB.</p>
                </div>
                <input type="file" ref={audioFileInputRef} onChange={(e) => handleAudioSelected(e.target.files?.[0] || null)} className="hidden" accept="audio/*" />
            </div>
        </div>
    )}

    {isCropModalOpen && originalImageUrl && (
        <ImageCropModal 
            imageUrl={originalImageUrl} 
            onClose={() => setIsCropModalOpen(false)} 
            onCropComplete={handleCropComplete} 
        />
    )}
    </>
  );
};

export default RichTextInput;