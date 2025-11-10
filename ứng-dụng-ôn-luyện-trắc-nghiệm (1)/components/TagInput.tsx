import React, { useState, KeyboardEvent } from 'react';
import { TagIcon, TrashIcon } from './Icons';

interface TagInputProps {
  tags: string[];
  setTags: (tags: string[]) => void;
  label: string;
  placeholder?: string;
}

const TagInput: React.FC<TagInputProps> = ({ tags, setTags, label, placeholder }) => {
  const [inputValue, setInputValue] = useState('');

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const newTag = inputValue.trim().replace(/\s+/g, '_'); // Replace spaces with underscores
      if (newTag && !tags.includes(newTag)) {
        setTags([...tags, newTag]);
      }
      setInputValue('');
    }
  };

  const removeTag = (tagToRemove: string) => {
    setTags(tags.filter(tag => tag !== tagToRemove));
  };

  return (
    <div>
      <label className="block text-sm font-medium text-gray-300 mb-1">{label}</label>
      <div className="flex flex-wrap items-center gap-2 p-2 bg-gray-700 border border-gray-600 rounded-md">
        <TagIcon className="h-5 w-5 text-gray-400 shrink-0" />
        {tags.map(tag => (
          <span key={tag} className="flex items-center gap-1 bg-gray-600 text-gray-200 text-sm font-medium px-2 py-0.5 rounded-md">
            {tag}
            <button
              type="button"
              onClick={() => removeTag(tag)}
              className="text-gray-400 hover:text-white"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </span>
        ))}
        <input
          type="text"
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder || 'Thêm nhãn...'}
          className="flex-grow bg-transparent focus:outline-none p-1 text-sm min-w-[100px]"
        />
      </div>
    </div>
  );
};

export default TagInput;
