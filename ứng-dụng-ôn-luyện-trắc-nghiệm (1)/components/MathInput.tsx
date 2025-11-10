import React from 'react';
import { FunctionIcon } from './Icons';
import MathRenderer from './MathRenderer';

interface MathInputProps {
  value: string;
  onChange: (value: string) => void;
  onOpenPalette: () => void;
  textareaRef?: React.RefObject<HTMLTextAreaElement>;
  label: string;
  placeholder?: string;
  rows?: number;
}

const MathInput: React.FC<MathInputProps> = ({
  value,
  onChange,
  onOpenPalette,
  textareaRef,
  label,
  placeholder,
  rows = 2,
}) => {
  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        {label && <label className="text-sm font-medium text-gray-300">{label}</label>}
        <button
          type="button"
          onClick={onOpenPalette}
          className="p-1 rounded-md hover:bg-indigo-500/20 text-indigo-400"
          aria-label={`Mở bảng chọn công thức cho ${label}`}
        >
          <FunctionIcon />
        </button>
      </div>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={e => onChange(e.target.value)}
        rows={rows}
        placeholder={placeholder}
        className="w-full bg-gray-700 border border-gray-600 rounded-md shadow-sm py-2 px-3 focus:outline-none focus:ring-indigo-500 focus:border-indigo-500 sm:text-sm"
      />
      {value.includes('$') && (
        <div className="mt-2 p-2 bg-gray-900/50 rounded-md border border-gray-700 min-h-[2.5rem] text-sm">
          <MathRenderer text={value} />
        </div>
      )}
    </div>
  );
};

export default MathInput;