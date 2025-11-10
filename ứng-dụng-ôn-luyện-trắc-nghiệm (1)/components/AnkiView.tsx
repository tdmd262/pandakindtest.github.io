import React, { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { produce } from 'immer';
import { Deck, Card, DeckOptions } from '../types';
// FIX: Added ImageIcon to imports.
import { CogIcon, PlusIcon, PencilIcon, TrashIcon, ChevronDownIcon, CollectionIcon, UploadIcon, XIcon, CropIcon, MusicNoteIcon, SearchIcon, ClockIcon, ExportIcon, SparklesIcon, DotsVerticalIcon, CheckCircleIcon, PandaIcon, ImageIcon } from './Icons';
import RichTextInput from './RichTextInput';
import TagInput from './TagInput';
import ImageCropModal from './ImageCropModal';
import { generateAnkiTemplateDocx, exportAnkiDataToDocx } from '../utils/docx-exporter';
import { GoogleGenAI, Type } from '@google/genai';

interface AnkiViewProps {
  decks: Deck[];
  cards: Card[];
  addCard: (cardData: Omit<Card, 'id' | 'dueDate' | 'interval' | 'easeFactor' | 'reps' | 'createdAt' | 'updatedAt' | 'suspended'>) => void;
  addDeck: (deckData: { name: string; parentId?: string; }) => Deck | null;
  updateCard: (card: Card) => void;
  updateCards: (cardIds: string[], newProps: Partial<Omit<Card, 'id' | 'createdAt'>>) => void;
  deleteCard: (cardId: string) => void;
  deleteCards: (cardIds: string[]) => void;
  updateDeck: (deck: Deck) => void;
  deleteDeck: (deckId: string) => void;
  importAnkiData: (data: { decks: Deck[], cards: Card[] }) => void;
  requestConfirmation: (title: string, message: React.ReactNode, onConfirm: () => void, options?: { confirmText?: string; confirmColor?: string; cancelText?: string; }) => void;
}

type AnkiSubView = 'decks' | 'add' | 'review' | 'browse';

type DeckWithStats = Deck & {
  newCount: number;
  learningCount: number;
  dueCount: number;
  children: DeckWithStats[];
};

const DEFAULT_DECK_OPTIONS: DeckOptions = {
  newCardsPerDay: 20,
  reviewsPerDay: 200,
  learningSteps: '1m 10m',
  graduatingInterval: 1,
  easyInterval: 4,
  relearningSteps: '10m',
  leechThreshold: 8,
  leechAction: 'tag_only',
  minimumInterval: 1,
  newCardGatherOrder: 'deck',
  newCardSortOrder: 'gathered',
  newCardOrder: 'mix',
  intradayLearningPriority: 'default',
  reviewSortOrder: 'default',
  fsrsEnabled: false,
  buryNewSiblings: false,
  buryReviewSiblings: false,
  buryInterdayLearningSiblings: false,
  autoplayAudio: true,
  skipQuestionOnReplay: false,
  maxAnswerSeconds: 60,
  showAnswerTimer: true,
  stopTimerOnAnswer: true,
  autoAdvanceQuestionSeconds: 0,
  autoAdvanceAnswerSeconds: 0,
  waitForAudio: true,
  autoAdvanceQuestionAction: 'show_answer',
  autoAdvanceAnswerAction: 'rate_good',
  easyDaysEnabled: false,
  initialEase: 250,
  easyBonus: 130,
  intervalModifier: 100,
  maxInterval: 36500,
  hardIntervalMultiplier: 120,
  lapseIntervalMultiplier: 0,
  customSchedulingEnabled: false,
};


const HelpTooltip: React.FC<{ text: React.ReactNode }> = ({ text }) => (
    <div className="relative group inline-block ml-1" tabIndex={0}>
        <div className="bg-gray-600 text-gray-200 rounded-full h-4 w-4 flex items-center justify-center text-xs font-bold cursor-help">?</div>
        <div className="absolute top-full left-0 mt-2 w-96 bg-gray-900 text-gray-300 text-xs rounded-md p-3 border border-gray-600 shadow-lg opacity-0 group-hover:opacity-100 group-focus:opacity-100 invisible group-hover:visible group-focus:visible z-20">
            {text}
        </div>
    </div>
);


// --- Helper Functions for Spaced Repetition ---

function formatInterval(days: number): string {
    if (days < 1) {
        const minutes = Math.round(days * 24 * 60);
        if (minutes < 1) return '<1m';
        if (minutes < 60) return `${minutes}m`;
        return `${(minutes/60).toFixed(1).replace('.0', '')}h`;
    }
    if (days < 30) {
        return `${Math.round(days)}d`;
    }
    if (days < 365) {
        return `${(days / 30).toFixed(1).replace('.0', '')}mo`;
    }
    return `${(days / 365).toFixed(1).replace('.0', '')}y`;
}

// --- Sub-Components for AnkiView ---

const DeckOptionsModal: React.FC<{
    deck: Deck;
    onClose: () => void;
    onSave: (deck: Deck) => void;
}> = ({ deck, onClose, onSave }) => {
    const [options, setOptions] = useState<DeckOptions>(deck.options || DEFAULT_DECK_OPTIONS);

    const handleSave = () => {
        onSave({ ...deck, options });
    };

    const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        const { name, value, type } = e.target;
        let finalValue: string | number | boolean = value;

        if (type === 'number') {
            finalValue = parseInt(value, 10);
            if (isNaN(finalValue)) finalValue = 0;
        } else if ((e.target as HTMLInputElement).type === 'checkbox') {
            finalValue = (e.target as HTMLInputElement).checked;
        }
        
        setOptions(prev => ({ ...prev, [name]: finalValue }));
    };

    const OptionInput = ({ name, label, type = 'number', help, children }: { name: keyof DeckOptions, label: string, type?: string, help?: React.ReactNode, children?: React.ReactNode }) => (
        <div>
            <label className="block text-sm font-medium text-gray-300">
                {label}
                {help && <HelpTooltip text={help} />}
            </label>
            {children ? (
                <select name={name} value={String(options[name])} onChange={handleInputChange} className="mt-1 w-full bg-gray-700 p-2 rounded-md border border-gray-600 text-sm">
                    {children}
                </select>
            ) : (
                <input
                    type={type}
                    name={name}
                    checked={type === 'checkbox' ? (options[name] as boolean) : undefined}
                    value={options[name] as any}
                    onChange={handleInputChange}
                    className={`mt-1 w-full bg-gray-700 p-2 rounded-md border border-gray-600 text-sm ${type === 'checkbox' ? 'h-5 w-5' : ''}`}
                />
            )}
        </div>
    );

    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4">
            <div className="bg-gray-800 p-6 rounded-lg w-full max-w-3xl h-[90vh] flex flex-col space-y-4">
                <h3 className="text-xl font-bold">Tùy chọn cho: {deck.name}</h3>
                <div className="flex-grow overflow-y-auto pr-2 -mr-2 space-y-6 text-sm">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 bg-gray-900/50 rounded-lg">
                        <h4 className="col-span-full text-lg font-semibold text-indigo-400 border-b border-gray-700 pb-2">Thẻ mới</h4>
                        <OptionInput name="newCardsPerDay" label="Thẻ mới/ngày" help="Số lượng thẻ mới tối đa được giới thiệu mỗi ngày." />
                        <OptionInput name="learningSteps" label="Các bước học (phút)" type="text" help="Khoảng thời gian để xem lại thẻ mới. Ví dụ: '1 10' có nghĩa là xem lại sau 1 phút và sau đó 10 phút." />
                        <OptionInput name="graduatingInterval" label="Khoảng cách tốt nghiệp (ngày)" help="Khoảng thời gian từ lần cuối bạn thấy một thẻ trong các bước học cho đến khi bạn thấy lại nó." />
                        <OptionInput name="easyInterval" label="Khoảng cách dễ (ngày)" help="Khoảng thời gian để xem lại một thẻ bạn đánh dấu 'Rất dễ' lần đầu tiên." />
                    </div>
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 bg-gray-900/50 rounded-lg">
                        <h4 className="col-span-full text-lg font-semibold text-indigo-400 border-b border-gray-700 pb-2">Ôn tập</h4>
                        <OptionInput name="reviewsPerDay" label="Lượt ôn tập tối đa/ngày" help="Số lượng thẻ ôn tập tối đa được hiển thị mỗi ngày." />
                        <OptionInput name="easyBonus" label="Thưởng 'Rất dễ'" help="Một hệ số nhân được áp dụng cho khoảng cách khi bạn đánh giá một thẻ là 'Rất dễ'." />
                        <OptionInput name="intervalModifier" label="Hệ số điều chỉnh khoảng cách" help="Một hệ số nhân được áp dụng cho tất cả các khoảng cách ôn tập." />
                        <OptionInput name="maxInterval" label="Khoảng cách tối đa (ngày)" help="Khoảng thời gian tối đa giữa các lần ôn tập." />
                    </div>
                     <div className="grid grid-cols-1 md:grid-cols-2 gap-6 p-4 bg-gray-900/50 rounded-lg">
                        <h4 className="col-span-full text-lg font-semibold text-indigo-400 border-b border-gray-700 pb-2">Quên thẻ</h4>
                        <OptionInput name="relearningSteps" label="Các bước học lại (phút)" type="text" help="Các bước cho các thẻ bạn đã quên trong quá trình ôn tập." />
                        <OptionInput name="lapseIntervalMultiplier" label="Hệ số khoảng cách khi quên" help="Phần trăm của khoảng cách trước đó để đặt cho một thẻ sau khi quên. Mặc định là 0 (reset)." />
                        <OptionInput name="minimumInterval" label="Khoảng cách tối thiểu (ngày)" help="Khoảng cách tối thiểu sau khi quên thẻ." />
                    </div>
                </div>
                <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
                    <button onClick={onClose} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button>
                    <button onClick={handleSave} className="bg-indigo-600 px-4 py-2 rounded-md">Lưu</button>
                </div>
            </div>
        </div>
    );
};

const AddCardForm: React.FC<{
    addCard: (cardData: Omit<Card, 'id' | 'dueDate' | 'interval' | 'easeFactor' | 'reps' | 'createdAt' | 'updatedAt' | 'suspended'>) => void;
    decks: Deck[];
    onCardAdded: () => void;
}> = ({ addCard, decks, onCardAdded }) => {
    const [deckId, setDeckId] = useState<string>(decks[0]?.id || '');
    const [cardType, setCardType] = useState<Card['cardType']>('basic');
    const [title, setTitle] = useState('');
    const [front, setFront] = useState('');
    const [back, setBack] = useState('');
    const [phonetic, setPhonetic] = useState('');
    const [synonyms, setSynonyms] = useState('');
    const [tags, setTags] = useState<string[]>([]);
    const [finalImageUrl, setFinalImageUrl] = useState<string | undefined>();
    const [vocabularyWord, setVocabularyWord] = useState('');
    const [definition, setDefinition] = useState('');
    const [cloze, setCloze] = useState('');
    const [example, setExample] = useState('');
    const [synonymsAntonyms, setSynonymsAntonyms] = useState('');
    const [audioUrl, setAudioUrl] = useState<string | undefined>();
    
    // States for image cropping
    const [originalImageUrl, setOriginalImageUrl] = useState<string | undefined>();
    const [isCropModalOpen, setIsCropModalOpen] = useState(false);
    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
    const [imageUrlInput, setImageUrlInput] = useState('');
    const [isUrlLoading, setIsUrlLoading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const audioFileInputRef = useRef<HTMLInputElement>(null);


    const resetForm = () => {
        setTitle(''); setFront(''); setBack(''); setPhonetic(''); setSynonyms(''); setTags([]);
        setFinalImageUrl(undefined); setOriginalImageUrl(undefined); setImageUrlInput('');
        setVocabularyWord(''); setDefinition(''); setCloze('');
        setExample(''); setSynonymsAntonyms(''); setAudioUrl(undefined);
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!deckId) {
            alert('Vui lòng chọn một bộ thẻ.');
            return;
        }
        let cardData: any = { deckId, cardType, tags };
        switch (cardType) {
            case 'basic': cardData = { ...cardData, front, back }; break;
            case 'pandakind': cardData = { ...cardData, title, front, back, imageUrl: finalImageUrl }; break;
            case 'english': cardData = { ...cardData, title, front, back, imageUrl: finalImageUrl, phonetic, synonyms }; break;
            case 'vocabulary': cardData = { ...cardData, front: '', back: '', vocabularyWord, definition, cloze, example, synonymsAntonyms, audioUrl, imageUrl: finalImageUrl, phonetic }; break;
        }

        addCard(cardData);
        resetForm();
        onCardAdded();
    };
    
    // Image handling functions
    const handleImageSelected = (file: File | Blob | null) => {
        if (!file || !file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
            alert('Vui lòng chọn tệp ảnh hợp lệ (tối đa 2MB).');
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
    const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
        for (let i = 0; i < event.clipboardData.items.length; i++) {
            if (event.clipboardData.items[i].type.startsWith('image/')) {
                const file = event.clipboardData.items[i].getAsFile();
                if (file) { event.preventDefault(); handleImageSelected(file); return; }
            }
        }
    };
     const handleUrlUpload = async () => {
        if (!imageUrlInput.trim()) { alert('Vui lòng nhập URL hình ảnh.'); return; }
        setIsUrlLoading(true);
        try {
            const response = await fetch(imageUrlInput);
            const blob = await response.blob();
            handleImageSelected(blob);
        } catch (error) { alert(`Không thể tải ảnh từ URL. Link có thể không hợp lệ hoặc bị chặn.`); } 
        finally { setIsUrlLoading(false); }
    };
    const handleCropComplete = (croppedImageUrl: string) => {
        setFinalImageUrl(croppedImageUrl);
        setIsCropModalOpen(false);
    };
    const handleAudioSelected = (file: File | null) => {
        if (!file || !file.type.startsWith('audio/') || file.size > 5 * 1024 * 1024) { // 5MB limit
            alert('Vui lòng chọn tệp âm thanh hợp lệ (tối đa 5MB).');
            return;
        }
        const reader = new FileReader();
        reader.onloadend = () => { setAudioUrl(reader.result as string); };
        reader.readAsDataURL(file);
    };
    
    return (
        <>
        <form onSubmit={handleSubmit} className="bg-gray-800 p-6 rounded-lg shadow-xl space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <select value={deckId} onChange={e => setDeckId(e.target.value)} className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" required>
                    <option value="">-- Chọn bộ thẻ --</option>
                    {decks.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select value={cardType} onChange={e => {setCardType(e.target.value as any); resetForm();}} className="w-full bg-gray-700 p-3 rounded-md border border-gray-600">
                    <option value="basic">Cơ bản</option>
                    <option value="pandakind">Pandakind (Hình ảnh)</option>
                    <option value="english">Tiếng Anh</option>
                    <option value="vocabulary">Từ vựng chi tiết</option>
                </select>
            </div>
            
             <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-4">
                    {(cardType === 'pandakind' || cardType === 'english') && (
                        <input type="text" value={title} onChange={e => setTitle(e.target.value)} placeholder="Tiêu đề (tùy chọn)" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" />
                    )}
                    {cardType !== 'vocabulary' && <RichTextInput label="Mặt trước" value={front} onChange={setFront} />}
                    {cardType !== 'vocabulary' && <RichTextInput label="Mặt sau" value={back} onChange={setBack} />}
                    
                    {cardType === 'english' && (
                        <>
                            <input type="text" value={phonetic} onChange={e => setPhonetic(e.target.value)} placeholder="Ngữ âm (tùy chọn)" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" />
                            <input type="text" value={synonyms} onChange={e => setSynonyms(e.target.value)} placeholder="Từ đồng nghĩa (tùy chọn)" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" />
                        </>
                    )}

                    {cardType === 'vocabulary' && (
                        <>
                             <input type="text" value={vocabularyWord} onChange={e => setVocabularyWord(e.target.value)} placeholder="* Từ vựng" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" required />
                             <input type="text" value={cloze} onChange={e => setCloze(e.target.value)} placeholder="Khuyết chữ (gợi ý)" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" />
                             <input type="text" value={phonetic} onChange={e => setPhonetic(e.target.value)} placeholder="Ngữ âm" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" />
                             <RichTextInput label="* Định nghĩa" value={definition} onChange={setDefinition} />
                             <RichTextInput label="Ví dụ" value={example} onChange={setExample} />
                             <input type="text" value={synonymsAntonyms} onChange={e => setSynonymsAntonyms(e.target.value)} placeholder="Từ đồng nghĩa & trái nghĩa" className="w-full bg-gray-700 p-3 rounded-md border border-gray-600" />
                        </>
                    )}
                </div>

                 <div className="space-y-4">
                     {(cardType === 'pandakind' || cardType === 'english' || cardType === 'vocabulary') && (
                         <div>
                            <label className="block text-sm font-medium text-gray-300 mb-2">Thêm Hình ảnh & Âm thanh</label>
                            <div className="space-y-3">
                                <div className="p-4 border-2 border-dashed border-gray-600 rounded-lg text-center bg-gray-900/50">
                                    {finalImageUrl ? (
                                        <div className="text-center">
                                            <img src={finalImageUrl} alt="Xem trước" className="max-h-24 object-contain rounded-md border border-gray-600 mx-auto" />
                                            <div className="flex items-center justify-center gap-2 mt-2">
                                                <button type="button" onClick={() => setIsCropModalOpen(true)} className="flex items-center gap-1 text-xs bg-gray-600 hover:bg-gray-500 px-2 py-1 rounded-md"><CropIcon /> Cắt lại</button>
                                                <button type="button" onClick={() => setFinalImageUrl(undefined)} className="flex items-center gap-1 text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa</button>
                                            </div>
                                        </div>
                                    ) : (
                                        <>
                                            <ImageIcon className="mx-auto h-8 w-8 text-gray-500"/>
                                            <button type="button" onClick={() => setIsUploadModalOpen(true)} className="mt-2 bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded-md text-sm">Thêm ảnh</button>
                                        </>
                                    )}
                                </div>
                                {cardType === 'vocabulary' && (
                                     <div className="p-4 border-2 border-dashed border-gray-600 rounded-lg text-center bg-gray-900/50">
                                        {audioUrl ? (
                                            <div className="flex flex-col items-center gap-2">
                                                <audio controls src={audioUrl} className="max-w-full h-8"></audio>
                                                <button type="button" onClick={() => setAudioUrl(undefined)} className="flex items-center gap-1 text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa</button>
                                            </div>
                                        ) : (
                                            <>
                                                <MusicNoteIcon className="mx-auto h-8 w-8 text-gray-500"/>
                                                <button type="button" onClick={() => audioFileInputRef.current?.click()} className="mt-2 bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded-md text-sm">Thêm âm thanh</button>
                                            </>
                                        )}
                                        <input type="file" ref={audioFileInputRef} onChange={e => handleAudioSelected(e.target.files?.[0] || null)} className="hidden" accept="audio/*" />
                                    </div>
                                )}
                            </div>
                        </div>
                     )}
                     <TagInput tags={tags} setTags={setTags} label="Nhãn (tùy chọn)" placeholder="Thêm nhãn và nhấn Enter"/>
                 </div>
             </div>


            <div className="pt-4 border-t border-gray-700">
                 <button type="submit" className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-4 rounded-md flex items-center justify-center gap-2 text-base">
                    <PlusIcon /> Thêm thẻ
                 </button>
            </div>
        </form>
         {isUploadModalOpen && (
             <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] p-4">
              <div className="bg-gray-900 border border-indigo-500 p-6 rounded-lg w-full max-w-lg space-y-4" onPaste={handlePaste}>
                 <div className="flex justify-between items-center"><h3 className="font-bold text-lg">Tải ảnh lên</h3><button onClick={() => setIsUploadModalOpen(false)}><XIcon /></button></div>
                 <div className="p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer" onClick={() => fileInputRef.current?.click()}><p>Dán (Ctrl+V) hoặc nhấp để chọn tệp</p></div>
                 <input type="file" ref={fileInputRef} onChange={(e) => handleImageSelected(e.target.files?.[0] || null)} className="hidden" accept="image/*" />
                 <div className="flex items-center gap-4"><hr className="flex-grow border-gray-600"/><span className="text-gray-500 text-sm">HOẶC</span><hr className="flex-grow border-gray-600"/></div>
                 <div className="flex gap-2">
                    <input type="url" value={imageUrlInput} onChange={e => setImageUrlInput(e.target.value)} placeholder="Dán link ảnh vào đây" className="w-full bg-gray-700 border border-gray-600 rounded-md p-2"/>
                    <button onClick={handleUrlUpload} disabled={isUrlLoading} className="bg-indigo-600 px-4 py-2 rounded-md disabled:opacity-50">{isUrlLoading ? '...' : 'Tải'}</button>
                 </div>
              </div>
            </div>
        )}
        {isCropModalOpen && originalImageUrl && <ImageCropModal imageUrl={originalImageUrl} onClose={() => setIsCropModalOpen(false)} onCropComplete={handleCropComplete} />}
        </>
    );
};

const BrowseView: React.FC<{
    decks: Deck[];
    cards: Card[];
    allTags: string[];
    getDescendantIds: (deckId: string) => string[];
    filteredCards: (Card & { deckName: string })[];
    filters: any;
    setFilters: (filters: any) => void;
    sort: { key: string; direction: string };
    setSort: (key: keyof Card) => void;
    isSelectMode: boolean;
    setIsSelectMode: (isSelectMode: boolean) => void;
    selectedCards: string[];
    setSelectedCards: (ids: string[]) => void;
    onBulkAction: (action: string, payload?: any) => void;
}> = ({ decks, allTags, filteredCards, filters, setFilters, sort, setSort, isSelectMode, setIsSelectMode, selectedCards, setSelectedCards, onBulkAction }) => {
    
    const [bulkAction, setBulkAction] = useState('');
    const [bulkDeckTarget, setBulkDeckTarget] = useState('');

    const handleFilterChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
        setFilters({ ...filters, [e.target.name]: e.target.value });
    };

    const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
        if (e.target.checked) {
            setSelectedCards(filteredCards.map(c => c.id));
        } else {
            setSelectedCards([]);
        }
    };
    
    const handleCardSelect = (cardId: string) => {
        setSelectedCards(
            selectedCards.includes(cardId)
                ? selectedCards.filter(id => id !== cardId)
                : [...selectedCards, cardId]
        );
    };

    const renderSortArrow = (key: keyof Card) => {
        if (sort.key !== key) return null;
        return sort.direction === 'asc' ? '▲' : '▼';
    };

    return (
        <div className="bg-gray-800 p-4 rounded-lg shadow-xl">
            <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4 mb-4">
                <input type="text" name="search" placeholder="Tìm kiếm..." value={filters.search} onChange={handleFilterChange} className="bg-gray-700 p-2 rounded-md" />
                <select name="deck" value={filters.deck} onChange={handleFilterChange} className="bg-gray-700 p-2 rounded-md">
                    <option value="all">Tất cả bộ thẻ</option>
                    {decks.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                </select>
                <select name="tag" value={filters.tag} onChange={handleFilterChange} className="bg-gray-700 p-2 rounded-md">
                    <option value="all">Tất cả nhãn</option>
                    {allTags.map(t => <option key={t} value={t}>{t}</option>)}
                </select>
                <select name="status" value={filters.status} onChange={handleFilterChange} className="bg-gray-700 p-2 rounded-md">
                    <option value="all">Mọi trạng thái</option>
                    <option value="new">Mới</option>
                    <option value="learning">Đang học</option>
                    <option value="due">Cần ôn</option>
                    <option value="suspended">Bị treo</option>
                </select>
                 <select name="date" value={filters.date} onChange={handleFilterChange} className="bg-gray-700 p-2 rounded-md">
                    <option value="all">Mọi thời điểm</option>
                    <option value="due">Cần ôn hôm nay</option>
                    <option value="overdue">Quá hạn</option>
                    <option value="added_today">Thêm hôm nay</option>
                    <option value="edited_today">Sửa hôm nay</option>
                </select>
            </div>
            
            {selectedCards.length > 0 && (
                <div className="bg-gray-900 p-3 rounded-md mb-4 flex items-center gap-4">
                    <span className="text-sm font-semibold">{selectedCards.length} thẻ được chọn</span>
                    <select value={bulkAction} onChange={e => setBulkAction(e.target.value)} className="bg-gray-700 p-2 rounded-md text-sm">
                        <option value="">-- Hành động --</option>
                        <option value="suspend">Treo thẻ</option>
                        <option value="unsuspend">Bỏ treo thẻ</option>
                        <option value="reschedule_new">Đặt lại thành thẻ mới</option>
                        <option value="reschedule_tomorrow">Hẹn ôn vào ngày mai</option>
                        <option value="change_deck">Chuyển bộ thẻ</option>
                        <option value="delete">Xóa thẻ</option>
                    </select>
                    {bulkAction === 'change_deck' && (
                        <select value={bulkDeckTarget} onChange={e => setBulkDeckTarget(e.target.value)} className="bg-gray-700 p-2 rounded-md text-sm">
                            <option value="">-- Chọn bộ thẻ đích --</option>
                             {decks.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
                        </select>
                    )}
                    <button onClick={() => onBulkAction(bulkAction, bulkDeckTarget)} disabled={!bulkAction} className="bg-indigo-600 px-3 py-2 rounded-md text-sm disabled:opacity-50">Thực hiện</button>
                </div>
            )}

            <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                    <thead className="bg-gray-700">
                        <tr>
                            <th className="p-3 w-8"><input type="checkbox" onChange={handleSelectAll} /></th>
                            <th className="p-3 cursor-pointer" onClick={() => setSort('deckName' as keyof Card)}>Bộ thẻ {renderSortArrow('deckName' as keyof Card)}</th>
                            <th className="p-3 cursor-pointer" onClick={() => setSort('front')}>Mặt trước {renderSortArrow('front')}</th>
                            <th className="p-3 cursor-pointer" onClick={() => setSort('back')}>Mặt sau {renderSortArrow('back')}</th>
                            <th className="p-3 cursor-pointer" onClick={() => setSort('createdAt')}>Ngày tạo {renderSortArrow('createdAt')}</th>
                            <th className="p-3 cursor-pointer" onClick={() => setSort('dueDate')}>Ngày ôn {renderSortArrow('dueDate')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredCards.map(card => (
                            <tr key={card.id} className={`border-b border-gray-700 ${card.suspended ? 'opacity-50 bg-gray-800' : ''}`}>
                                <td className="p-3"><input type="checkbox" checked={selectedCards.includes(card.id)} onChange={() => handleCardSelect(card.id)} /></td>
                                <td className="p-3">{card.deckName}</td>
                                <td className="p-3"><div className="truncate max-w-xs" dangerouslySetInnerHTML={{__html: card.front || card.vocabularyWord || ''}} /></td>
                                <td className="p-3"><div className="truncate max-w-xs" dangerouslySetInnerHTML={{__html: card.back || card.definition || ''}} /></td>
                                <td className="p-3 whitespace-nowrap">{new Date(card.createdAt).toLocaleDateString()}</td>
                                <td className="p-3 whitespace-nowrap">{new Date(card.dueDate).toLocaleDateString()}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
};

const EditCardModal: React.FC<{
    card: Card;
    onSave: (card: Card) => void;
    onClose: () => void;
}> = ({ card, onSave, onClose }) => {
    const [title, setTitle] = useState(card.title || '');
    const [front, setFront] = useState(card.front);
    const [back, setBack] = useState(card.back);
    const [phonetic, setPhonetic] = useState(card.phonetic || '');
    const [synonyms, setSynonyms] = useState(card.synonyms || '');
    const [tags, setTags] = useState<string[]>(card.tags || []);
    const [finalImageUrl, setFinalImageUrl] = useState(card.imageUrl);
    
    // Vocabulary fields
    const [vocabularyWord, setVocabularyWord] = useState(card.vocabularyWord || '');
    const [definition, setDefinition] = useState(card.definition || '');
    const [cloze, setCloze] = useState(card.cloze || '');
    const [example, setExample] = useState(card.example || '');
    const [synonymsAntonyms, setSynonymsAntonyms] = useState(card.synonymsAntonyms || '');
    const [audioUrl, setAudioUrl] = useState(card.audioUrl);
    const audioFileInputRef = useRef<HTMLInputElement>(null);

    // States for image cropping
    const [originalImageUrl, setOriginalImageUrl] = useState<string | undefined>();
    const [isCropModalOpen, setIsCropModalOpen] = useState(false);
    const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
    const [imageUrlInput, setImageUrlInput] = useState('');
    const [isUrlLoading, setIsUrlLoading] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        setTitle(card.title || '');
        setFront(card.front);
        setBack(card.back);
        setPhonetic(card.phonetic || '');
        setSynonyms(card.synonyms || '');
        setTags(card.tags || []);
        setFinalImageUrl(card.imageUrl);
        // Vocab
        setVocabularyWord(card.vocabularyWord || '');
        setDefinition(card.definition || '');
        setCloze(card.cloze || '');
        setExample(card.example || '');
        setSynonymsAntonyms(card.synonymsAntonyms || '');
        setAudioUrl(card.audioUrl);
    }, [card]);

    const handleSave = () => {
        onSave({ 
            ...card, 
            title: ['pandakind', 'english'].includes(card.cardType) ? title : undefined,
            front, 
            back,
            imageUrl: ['pandakind', 'english', 'vocabulary'].includes(card.cardType) ? finalImageUrl : undefined,
            phonetic: ['english', 'vocabulary'].includes(card.cardType) ? phonetic : undefined,
            synonyms: card.cardType === 'english' ? synonyms : undefined,
            vocabularyWord: card.cardType === 'vocabulary' ? vocabularyWord : undefined,
            definition: card.cardType === 'vocabulary' ? definition : undefined,
            cloze: card.cardType === 'vocabulary' ? cloze : undefined,
            example: card.cardType === 'vocabulary' ? example : undefined,
            synonymsAntonyms: card.cardType === 'vocabulary' ? synonymsAntonyms : undefined,
            audioUrl: card.cardType === 'vocabulary' ? audioUrl : undefined,
            tags
        });
        onClose();
    };
    
    // Image handling functions (reused from AddQuestionsView)
    const handleImageSelected = (file: File | Blob | null) => {
        if (!file || !file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) {
            alert('Vui lòng chọn tệp ảnh hợp lệ (tối đa 2MB).');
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
    const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
        for (let i = 0; i < event.clipboardData.items.length; i++) {
            if (event.clipboardData.items[i].type.startsWith('image/')) {
                const file = event.clipboardData.items[i].getAsFile();
                if (file) { event.preventDefault(); handleImageSelected(file); return; }
            }
        }
    };
    const handleCropComplete = (croppedImageUrl: string) => {
        setFinalImageUrl(croppedImageUrl);
        setIsCropModalOpen(false);
    };
    const handleAudioSelected = (file: File | null) => {
        if (!file || !file.type.startsWith('audio/') || file.size > 5 * 1024 * 1024) { // 5MB limit
            alert('Vui lòng chọn tệp âm thanh hợp lệ (tối đa 5MB).');
            return;
        }
        const reader = new FileReader();
        reader.onloadend = () => { setAudioUrl(reader.result as string); };
        reader.readAsDataURL(file);
    };

    const renderFormFields = () => {
        switch(card.cardType) {
            case 'vocabulary':
                return (
                    <>
                        <div>
                             <label className="block text-sm font-medium text-gray-300 mb-1">Từ vựng</label>
                             <input type="text" value={vocabularyWord} onChange={e => setVocabularyWord(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm"/>
                        </div>
                        <div>
                             <label className="block text-sm font-medium text-gray-300 mb-1">Khuyết chữ (gợi ý)</label>
                             <input type="text" value={cloze} onChange={e => setCloze(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm" placeholder="Ví dụ: de__se cho demise"/>
                        </div>
                        <div>
                             <label className="block text-sm font-medium text-gray-300 mb-1">Kí hiệu ngữ âm</label>
                             <input type="text" value={phonetic} onChange={e => setPhonetic(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm" placeholder="/dɪˈmaɪz/"/>
                        </div>
                        <RichTextInput label="Định nghĩa" value={definition} onChange={setDefinition} />
                        <RichTextInput label="Ví dụ" value={example} onChange={setExample} />
                        <div>
                            <label className="block text-sm font-medium text-gray-300 mb-1">Từ cùng nghĩa & trái nghĩa</label>
                            <input type="text" value={synonymsAntonyms} onChange={e => setSynonymsAntonyms(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm" placeholder="đồng nghĩa: ..., trái nghĩa: ..."/>
                        </div>
                        <div>
                             <label className="block text-sm font-medium text-gray-300 mb-1">Hình ảnh</label>
                             <div className="p-4 border-2 border-dashed border-gray-600 rounded-lg text-center">
                                {finalImageUrl ? (
                                    <div className="text-center">
                                        <img src={finalImageUrl} alt="Xem trước" className="max-h-32 object-contain rounded-md border border-gray-600 mx-auto" />
                                        <div className="flex items-center justify-center gap-2 mt-2">
                                            <button type="button" onClick={() => setIsCropModalOpen(true)} className="flex items-center gap-1 text-xs bg-gray-600 hover:bg-gray-500 px-2 py-1 rounded-md"><CropIcon /> Cắt lại</button>
                                            <button type="button" onClick={() => setFinalImageUrl(undefined)} className="flex items-center gap-1 text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa</button>
                                        </div>
                                    </div>
                                ) : (
                                    <button type="button" onClick={() => setIsUploadModalOpen(true)} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-md text-sm">Tải ảnh lên</button>
                                )}
                             </div>
                         </div>
                         <div>
                            <label className="block text-sm font-medium text-gray-300 mb-1">Âm thanh</label>
                            <div className="p-4 border-2 border-dashed border-gray-600 rounded-lg text-center">
                                {audioUrl ? (
                                    <div className="flex flex-col items-center gap-2">
                                        <audio controls src={audioUrl} className="max-w-full h-10"></audio>
                                        <button type="button" onClick={() => setAudioUrl(undefined)} className="flex items-center gap-1 text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa</button>
                                    </div>
                                ) : (
                                    <button type="button" onClick={() => audioFileInputRef.current?.click()} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-md text-sm">Tải âm thanh</button>
                                )}
                                <input type="file" ref={audioFileInputRef} onChange={e => handleAudioSelected(e.target.files?.[0] || null)} className="hidden" accept="audio/*" />
                            </div>
                        </div>
                    </>
                );
            case 'english':
            case 'pandakind':
                return (
                    <>
                        <div>
                             <label className="block text-sm font-medium text-gray-300 mb-1">Tiêu đề</label>
                             <input type="text" value={title} onChange={e => setTitle(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm"/>
                        </div>
                        <RichTextInput label="Mặt trước" value={front} onChange={setFront} />
                        <RichTextInput label="Mặt sau" value={back} onChange={setBack} />
                        {card.cardType === 'english' && (
                            <>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1">Kí hiệu ngữ âm</label>
                                    <input type="text" value={phonetic} onChange={e => setPhonetic(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm" placeholder="/fəˈnetɪk/..."/>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1">Các từ cùng nghĩa</label>
                                    <input type="text" value={synonyms} onChange={e => setSynonyms(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 text-sm" placeholder="word, term, expression..."/>
                                </div>
                            </>
                         )}
                         <div>
                             <label className="block text-sm font-medium text-gray-300 mb-1">Hình ảnh</label>
                             <div className="p-4 border-2 border-dashed border-gray-600 rounded-lg text-center">
                                {finalImageUrl ? (
                                    <div className="text-center">
                                        <img src={finalImageUrl} alt="Xem trước" className="max-h-32 object-contain rounded-md border border-gray-600 mx-auto" />
                                        <div className="flex items-center justify-center gap-2 mt-2">
                                            <button type="button" onClick={() => setIsCropModalOpen(true)} className="flex items-center gap-1 text-xs bg-gray-600 hover:bg-gray-500 px-2 py-1 rounded-md"><CropIcon /> Cắt lại</button>
                                            <button type="button" onClick={() => setFinalImageUrl(undefined)} className="flex items-center gap-1 text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa</button>
                                        </div>
                                    </div>
                                ) : (
                                    <button type="button" onClick={() => setIsUploadModalOpen(true)} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-md text-sm">Tải ảnh lên</button>
                                )}
                             </div>
                         </div>
                    </>
                );
            case 'basic':
            default:
                 return (
                    <>
                        <RichTextInput label="Mặt trước" value={front} onChange={setFront} />
                        <RichTextInput label="Mặt sau" value={back} onChange={setBack} />
                    </>
                );
        }
    }

    return (
        <>
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[60] p-4">
            <div className="bg-gray-800 p-6 rounded-lg w-full max-w-3xl shadow-xl">
                 <h3 className="text-xl font-bold mb-4">Chỉnh sửa Thẻ</h3>
                 <div className="space-y-4 max-h-[70vh] overflow-y-auto pr-2">
                     {renderFormFields()}
                     <TagInput
                        label="Nhãn"
                        tags={tags}
                        setTags={setTags}
                        placeholder="y-khoa sinh-ly..."
                    />
                 </div>
                 <div className="flex justify-end gap-3 pt-4 mt-4 border-t border-gray-700">
                    <button type="button" onClick={onClose} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-md">Hủy</button>
                    <button type="button" onClick={handleSave} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md">Lưu thay đổi</button>
                 </div>
            </div>
        </div>
        {isUploadModalOpen && (
             <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[70] p-4">
              <div className="bg-gray-900 border border-indigo-500 p-6 rounded-lg w-full max-w-lg space-y-4" onPaste={handlePaste}>
                 <div className="flex justify-between items-center"><h3 className="font-bold text-lg">Tải ảnh lên</h3><button onClick={() => setIsUploadModalOpen(false)}><XIcon /></button></div>
                 <div className="p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer" onClick={() => fileInputRef.current?.click()}><p>Dán (Ctrl+V) hoặc nhấp để chọn tệp</p></div>
                 <input type="file" ref={fileInputRef} onChange={(e) => handleImageSelected(e.target.files?.[0] || null)} className="hidden" accept="image/*" />
              </div>
            </div>
        )}
        {isCropModalOpen && originalImageUrl && <ImageCropModal imageUrl={originalImageUrl} onClose={() => setIsCropModalOpen(false)} onCropComplete={handleCropComplete} />}
        </>
    );
};

const CardBrowser: React.FC<{
    selectedDeckId: string;
    decks: Deck[];
    cards: Card[];
    onEdit: (card: Card) => void;
    onDelete: (cardId: string) => void;
    getDescendantIds: (deckId: string) => string[];
}> = ({ selectedDeckId, decks, cards, onEdit, onDelete, getDescendantIds }) => {

    const cardsInDeck = useMemo(() => {
        if (!selectedDeckId) return [];
        const deckIds = getDescendantIds(selectedDeckId);
        const deckIdSet = new Set(deckIds);
        return cards.filter(card => deckIdSet.has(card.deckId));
    }, [selectedDeckId, cards, getDescendantIds]);
    
    const selectedDeck = decks.find(d => d.id === selectedDeckId);

    const renderCardPreview = (card: Card) => {
        switch (card.cardType) {
            case 'vocabulary':
                return (
                    <>
                        <div className="w-1/2 pr-2 overflow-hidden space-y-1">
                            <div className="text-xs text-gray-400">Từ vựng</div>
                            <div className="truncate font-semibold">{card.vocabularyWord}</div>
                        </div>
                        <div className="w-1/2 pl-2 border-l border-gray-600 overflow-hidden space-y-1">
                            <div className="text-xs text-gray-400">Định nghĩa</div>
                            <div className="truncate" dangerouslySetInnerHTML={{ __html: card.definition || '' }} />
                        </div>
                    </>
                );
            case 'basic':
            case 'pandakind':
            case 'english':
            default:
                return (
                    <>
                        <div className="w-1/2 pr-2 overflow-hidden space-y-1">
                            <div className="text-xs text-gray-400">Mặt trước</div>
                            <div className="truncate" dangerouslySetInnerHTML={{ __html: card.front || '' }} />
                        </div>
                        <div className="w-1/2 pl-2 border-l border-gray-600 overflow-hidden space-y-1">
                            <div className="text-xs text-gray-400">Mặt sau</div>
                            <div className="truncate" dangerouslySetInnerHTML={{ __html: card.back || '' }} />
                        </div>
                    </>
                );
        }
    };

    return (
        <div className="mt-6">
            <h4 className="text-lg font-semibold mb-4 text-indigo-400">Thẻ trong '{selectedDeck?.name.replace(/^[+-]\s*/, '')}' ({cardsInDeck.length})</h4>
            {cardsInDeck.length === 0 ? (
                <div className="text-center text-gray-500 py-10 border-2 border-dashed border-gray-700 rounded-lg">
                    <CollectionIcon className="mx-auto h-12 w-12 text-gray-600" />
                    <p className="mt-2">Bộ thẻ này (và các bộ thẻ con) chưa có thẻ nào.</p>
                </div>
            ) : (
                <div className="space-y-2 max-h-[40vh] overflow-y-auto pr-2 -mr-2">
                    {cardsInDeck.map((card, index) => (
                        <div key={card.id} className={`p-3 rounded-md ${index % 2 === 0 ? 'bg-gray-700/50' : 'bg-gray-700/20'}`}>
                            {(card.cardType === 'pandakind' || card.cardType === 'english') && card.title && <p className="font-bold text-sm text-indigo-300 mb-2">{card.title}</p>}
                            <div className="flex justify-between items-start text-sm">
                                {renderCardPreview(card)}
                                <div className="flex items-center gap-1 ml-4 shrink-0">
                                    <button onClick={() => onEdit(card)} className="p-2 text-indigo-400 hover:bg-indigo-500/20 rounded-full"><PencilIcon /></button>
                                    <button onClick={() => onDelete(card.id)} className="p-2 text-red-400 hover:bg-red-500/20 rounded-full"><TrashIcon /></button>
                                </div>
                            </div>
                            {card.imageUrl && <img src={card.imageUrl} alt="Card image" className="max-h-20 rounded mt-2 border border-gray-600" />}
                            {card.cardType === 'english' && (
                                <div className="text-xs mt-1 space-y-1">
                                    {card.phonetic && <p className="text-cyan-400">Ngữ âm: {card.phonetic}</p>}
                                    {card.synonyms && <p className="text-purple-400">Từ cùng nghĩa: {card.synonyms}</p>}
                                </div>
                            )}
                            {card.tags && card.tags.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-gray-600/50 flex flex-wrap gap-1">
                                    {card.tags.map(tag => (
                                        <span key={tag} className="bg-gray-600 text-gray-300 text-xs font-medium px-2 py-0.5 rounded-full">
                                            {tag}
                                        </span>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const DecksList: React.FC<{
    decksWithStats: DeckWithStats[];
    selectedDeckId: string | null;
    setSelectedDeckId: (id: string | null) => void;
    settingsMenuDeckId: string | null;
    setSettingsMenuDeckId: (id: string | null) => void;
    onRename: (deck: Deck) => void;
    onOptions: (deck: Deck) => void;
    onExport: (deck: Deck) => void;
    onDelete: (deck: Deck) => void;
}> = ({
    decksWithStats,
    selectedDeckId,
    setSelectedDeckId,
    settingsMenuDeckId,
    setSettingsMenuDeckId,
    onRename,
    onOptions,
    onExport,
    onDelete,
}) => {
    const [hoveredDeckId, setHoveredDeckId] = useState<string | null>(null);
    const settingsMenuRef = useRef<HTMLDivElement>(null);

     useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (settingsMenuRef.current && !settingsMenuRef.current.contains(event.target as Node)) {
                const targetElement = event.target as HTMLElement;
                if (!targetElement.closest('[data-cog-button="true"]')) {
                    setSettingsMenuDeckId(null);
                }
            }
        };
        document.addEventListener('mousedown', handleClickOutside);
        return () => {
            document.removeEventListener('mousedown', handleClickOutside);
        };
    }, [setSettingsMenuDeckId]);

    
    const renderDeck = (deck: DeckWithStats, level: number): React.ReactNode => {
        const isSelected = selectedDeckId === deck.id;
        const displayName = deck.name.replace(/^[+-]\s*/, '');

        return (
            <div key={deck.id} className="relative group/deck">
                {level > 0 && <span className="absolute left-0 top-1/2 -mt-px w-4 h-px bg-gray-700" style={{left: `${level*24 - 16}px`}}></span>}
                {level > 0 && <span className="absolute left-0 top-0 h-full w-px bg-gray-700 group-last/deck:h-1/2" style={{left: `${level*24 - 16}px`}}></span>}
                
                 <div
                    className={`flex items-center cursor-pointer rounded-md transition-colors p-2 pr-4 my-1 ml-6`}
                    style={{ marginLeft: `${level * 24}px` }}
                    onMouseEnter={() => setHoveredDeckId(deck.id)}
                    onMouseLeave={() => setHoveredDeckId(null)}
                    onClick={() => setSelectedDeckId(deck.id === selectedDeckId ? null : deck.id)}
                 >
                 <div
                    className={`absolute inset-0 rounded-md border ${isSelected ? 'border-indigo-700 bg-indigo-900/50' : 'border-transparent group-hover/deck:bg-gray-700/50'}`}
                 ></div>
                    <div className="relative flex-grow flex items-center gap-2 overflow-hidden">
                        <ChevronDownIcon className="h-4 w-4 text-gray-500 shrink-0" />
                        <span className="truncate" title={displayName}>{displayName}</span>
                    </div>
                    <div className="relative flex items-center gap-2 shrink-0 text-sm font-semibold">
                        {deck.newCount > 0 && <span className="text-blue-400 px-2 py-0.5 rounded-full bg-blue-900/50">{deck.newCount}</span>}
                        {deck.learningCount > 0 && <span className="text-orange-400 px-2 py-0.5 rounded-full bg-orange-900/50">{deck.learningCount}</span>}
                        {deck.dueCount > 0 && <span className="text-green-400 px-2 py-0.5 rounded-full bg-green-900/50">{deck.dueCount}</span>}
                    </div>

                    <div className="relative flex items-center justify-end w-8 shrink-0 gap-1 z-10">
                         {(hoveredDeckId === deck.id || settingsMenuDeckId === deck.id) && (
                             <>
                                <button
                                    data-cog-button="true"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        setSettingsMenuDeckId(deck.id === settingsMenuDeckId ? null : deck.id);
                                    }}
                                    className="p-1 rounded-full text-gray-400 hover:text-gray-100 hover:bg-gray-600"
                                    title="Tùy chọn bộ thẻ"
                                >
                                    <CogIcon className="h-5 w-5" />
                                </button>
                            </>
                         )}
                         {settingsMenuDeckId === deck.id && (
                            <div ref={settingsMenuRef} className="absolute right-0 top-full mt-1 w-40 bg-gray-900 border border-gray-600 rounded-md shadow-lg z-20">
                                <button onClick={(e) => { e.stopPropagation(); onRename(deck); setSettingsMenuDeckId(null); }} className="block w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-700 rounded-t-md">Đổi tên</button>
                                <button onClick={(e) => { e.stopPropagation(); onOptions(deck); setSettingsMenuDeckId(null); }} className="block w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-700">Tùy chọn</button>
                                <button onClick={(e) => { e.stopPropagation(); onExport(deck); setSettingsMenuDeckId(null); }} className="block w-full text-left px-4 py-2 text-sm text-gray-300 hover:bg-gray-700">Xuất</button>
                                <button onClick={(e) => { e.stopPropagation(); onDelete(deck); setSettingsMenuDeckId(null); }} className="block w-full text-left px-4 py-2 text-sm text-red-400 hover:bg-red-500/20 rounded-b-md">Xóa</button>
                            </div>
                         )}
                    </div>
                </div>
                {deck.children.length > 0 && (
                    <div className="">
                        {deck.children.map((child) => renderDeck(child, level + 1))}
                    </div>
                )}
            </div>
        );
    };

    return (
        <div>
            {decksWithStats.map((deck) => renderDeck(deck, 0))}
        </div>
    );
};

const ReviewSession: React.FC<{
    reviewQueue: Card[];
    updateCard: (card: Card) => void;
    onFinish: (count: number) => void;
}> = ({ reviewQueue, updateCard, onFinish }) => {
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isFlipped, setIsFlipped] = useState(false);
    const [userVocabularyAnswer, setUserVocabularyAnswer] = useState('');
    const answerInputRef = useRef<HTMLInputElement>(null);
    
    useEffect(() => {
        setIsFlipped(false);
        setUserVocabularyAnswer('');
        setTimeout(() => answerInputRef.current?.focus(), 300); // Delay for animation
    }, [currentIndex]);
    
    const calculateNextIntervals = (card: Card) => {
        const intervals = {
            again: 1 / (24 * 60) * 10, // 10 minutes
            hard: 0,
            good: 0,
            easy: 0,
        };

        const oldReps = card.reps || 0;
        const oldInterval = card.interval || 0;
        const oldEaseFactor = card.easeFactor || 2.5;

        if (oldReps === 0) { // New card graduating intervals
            intervals.hard = 1;
            intervals.good = 3;
            intervals.easy = 5;
        } else { // Review card intervals
            const easeFactor = Math.max(1.3, oldEaseFactor);
            intervals.hard = Math.max(oldInterval + 1, oldInterval * 1.2);
            intervals.good = Math.ceil(oldInterval * easeFactor);
            intervals.easy = Math.ceil(oldInterval * easeFactor * 1.3); // 1.3 is easy bonus
        }
        
        return intervals;
    };

    const card = reviewQueue[currentIndex];
    const nextIntervals = useMemo(() => {
        if (!card) return null;
        return calculateNextIntervals(card);
    }, [card]);

    const handleRating = (quality: 1 | 3 | 4 | 5) => {
        const card = reviewQueue[currentIndex];
        const updatedCard = produce(card, draft => {
            if (quality < 3) { // Again
                draft.reps = 0; // Treat as a lapse, reset reps
                draft.interval = 1 / (24 * 60) * 10; // 10 minutes
                draft.easeFactor = Math.max(1.3, (draft.easeFactor || 2.5) - 0.2);
            } else { // Pass
                const oldReps = draft.reps || 0;
                const oldInterval = draft.interval || 0;
                const oldEaseFactor = draft.easeFactor || 2.5;
    
                draft.reps = oldReps + 1;
                const newEF = oldEaseFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02));
                draft.easeFactor = Math.max(1.3, newEF);
    
                if (oldReps === 0) { // Graduating a new card
                    switch(quality) {
                        case 3: draft.interval = 1; break; // Hard
                        case 4: draft.interval = 3; break; // Good
                        case 5: draft.interval = 5; break; // Easy
                    }
                } else { // Reviewing an existing card
                    const easeFactor = Math.max(1.3, oldEaseFactor);
                    if (quality === 3) { // Hard
                        draft.interval = Math.max(oldInterval + 1, Math.ceil(oldInterval * 1.2));
                    } else if (quality === 4) { // Good
                        draft.interval = Math.ceil(oldInterval * easeFactor);
                    } else { // Easy
                        draft.interval = Math.ceil(oldInterval * easeFactor * 1.3); // Easy bonus
                    }
                }
            }
            
            draft.interval = Math.min(draft.interval, 36500); // Max interval
    
            const newDueDate = new Date();
            if (draft.interval < 1) { // Learning step (interval in days < 1)
                const minutes = Math.round(draft.interval * 24 * 60);
                newDueDate.setMinutes(newDueDate.getMinutes() + minutes);
            } else { // Review step
                newDueDate.setDate(newDueDate.getDate() + Math.round(draft.interval));
                // Set time to start of day for reviews
                newDueDate.setHours(4, 0, 0, 0); 
            }
            draft.dueDate = newDueDate.toISOString();
        });
        updateCard(updatedCard);
        
        if (currentIndex < reviewQueue.length - 1) {
            setCurrentIndex(currentIndex + 1);
        } else {
            onFinish(reviewQueue.length);
        }
    };
    
    if (!card) {
        return <div className="text-center p-8">Đã hoàn thành phiên ôn tập!</div>;
    }

    const renderCardContent = (side: 'front' | 'back') => {
        if (card.cardType === 'vocabulary') {
            const answer = card.vocabularyWord || '';
            const comparison = isFlipped ? [...answer].map((char, i) => {
                if (i >= userVocabularyAnswer.length) {
                    return <span key={i} className="text-gray-500">{char}</span>;
                }
                return userVocabularyAnswer[i].toLowerCase() === char.toLowerCase() ?
                    <span key={i} className="text-green-400">{char}</span> :
                    <span key={i} className="text-red-400">{char}</span>;
            }) : null;
            
            const userAnswerDisplay = isFlipped ? [...userVocabularyAnswer].map((char, i) => {
                if (i >= answer.length) {
                    return <span key={i} className="text-red-400">{char}</span>;
                }
                 return userVocabularyAnswer[i].toLowerCase() === answer[i].toLowerCase() ?
                    <span key={i} className="text-green-400 bg-green-900/50">{char}</span> :
                    <span key={i} className="text-red-400 bg-red-900/50">{char}</span>;
            }) : null;

            return (
                <div className="text-center space-y-4">
                    {side === 'back' ? (
                        <>
                            <div className="text-2xl font-mono tracking-widest p-2 bg-gray-900 rounded-md inline-block">{userAnswerDisplay}</div>
                            <div className="text-xl">&darr;</div>
                            <div className="text-4xl font-bold font-mono tracking-widest p-2 bg-gray-900 rounded-md inline-block">{comparison}</div>
                            {card.phonetic && <p className="text-xl text-cyan-400">{card.phonetic}</p>}
                            {card.audioUrl && <audio controls src={card.audioUrl} className="mx-auto my-4 max-w-full"></audio>}
                            <div className="text-lg text-gray-300" dangerouslySetInnerHTML={{ __html: card.definition || '' }}></div>
                            {card.example && <div className="text-base italic text-gray-400 p-2 border-l-4 border-gray-600 my-4" dangerouslySetInnerHTML={{ __html: card.example }}></div>}
                            {card.synonymsAntonyms && <p className="text-sm text-purple-400">{card.synonymsAntonyms}</p>}
                            {card.imageUrl && <img src={card.imageUrl} alt="Vocabulary illustration" className="max-w-xs max-h-64 mx-auto rounded-lg mt-4" />}
                        </>
                    ) : (
                        <>
                            {card.cloze && <h2 className="text-4xl font-bold tracking-widest text-indigo-400" dangerouslySetInnerHTML={{__html: card.cloze.replace(/_/g, '<span class="text-gray-600">_</span>')}}></h2>}
                            <div className="text-lg text-gray-300" dangerouslySetInnerHTML={{ __html: card.definition || '' }}></div>
                            <div className="my-6">
                                <input
                                    ref={answerInputRef}
                                    type="text"
                                    value={userVocabularyAnswer}
                                    onChange={(e) => setUserVocabularyAnswer(e.target.value)}
                                    onKeyDown={(e) => e.key === 'Enter' && setIsFlipped(true)}
                                    placeholder="Gõ câu trả lời của bạn..."
                                    className="w-full max-w-md mx-auto bg-gray-900 border-b-2 border-indigo-500 text-center text-xl p-2 focus:outline-none"
                                />
                            </div>
                            {card.imageUrl && <img src={card.imageUrl} alt="Vocabulary hint" className="max-w-xs max-h-64 mx-auto rounded-lg mt-4 opacity-80" />}
                        </>
                    )}
                </div>
            )
        }
        
        // Default card types
        return <div className="prose prose-invert prose-lg mx-auto" dangerouslySetInnerHTML={{ __html: side === 'front' ? card.front : card.back }} />
    }


    return (
        <div className="fixed inset-0 bg-gray-900/90 z-50 p-4 sm:p-8 flex flex-col justify-center items-center backdrop-blur-sm">
            <div className="w-full max-w-3xl">
                <div style={{ perspective: '1000px'}}>
                    <div className={`relative w-full min-h-[50vh] transition-transform duration-500 ease-in-out`} style={{ transformStyle: 'preserve-3d', transform: isFlipped ? 'rotateY(180deg)' : 'rotateY(0deg)' }}>
                        {/* Front of the card */}
                        <div className="absolute inset-0 bg-gray-800 p-8 rounded-xl shadow-2xl flex flex-col justify-center" style={{ backfaceVisibility: 'hidden' }}>
                           {renderCardContent('front')}
                        </div>
                        {/* Back of the card */}
                        <div className="absolute inset-0 bg-gray-800 p-8 rounded-xl shadow-2xl flex flex-col justify-center" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
                           {renderCardContent('back')}
                        </div>
                    </div>
                </div>

                {!isFlipped ? (
                    <div className="mt-8 text-center">
                        <button onClick={() => setIsFlipped(true)} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-12 rounded-lg">
                            Lật thẻ
                        </button>
                    </div>
                ) : (
                    <div className="mt-8 pt-8 border-t border-gray-700">
                        <div className="grid grid-cols-4 gap-4">
                            {nextIntervals && (
                                <>
                                    <button onClick={() => handleRating(1)} className="flex flex-col items-center justify-center bg-red-800 hover:bg-red-700 text-white font-semibold py-3 px-2 rounded-lg transition-colors">
                                        Học lại
                                        <span className="text-sm font-normal">{formatInterval(nextIntervals.again)}</span>
                                    </button>
                                    <button onClick={() => handleRating(3)} className="flex flex-col items-center justify-center bg-orange-700 hover:bg-orange-600 text-white font-semibold py-3 px-2 rounded-lg transition-colors">
                                        Khó
                                        <span className="text-sm font-normal">{formatInterval(nextIntervals.hard)}</span>
                                    </button>
                                    <button onClick={() => handleRating(4)} className="flex flex-col items-center justify-center bg-green-700 hover:bg-green-600 text-white font-semibold py-3 px-2 rounded-lg transition-colors">
                                        Dễ
                                        <span className="text-sm font-normal">{formatInterval(nextIntervals.good)}</span>
                                    </button>
                                    <button onClick={() => handleRating(5)} className="flex flex-col items-center justify-center bg-blue-700 hover:bg-blue-600 text-white font-semibold py-3 px-2 rounded-lg transition-colors">
                                        Rất dễ
                                        <span className="text-sm font-normal">{formatInterval(nextIntervals.easy)}</span>
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                )}
                <div className="mt-8 text-sm text-gray-400">
                    <div className="flex justify-between">
                        <span>Tiến độ</span>
                        <span>{currentIndex + 1} / {reviewQueue.length}</span>
                    </div>
                    <div className="w-full bg-gray-600 rounded-full h-2.5 mt-1">
                        <div className="bg-green-500 h-2.5 rounded-full" style={{ width: `${((currentIndex + 1) / reviewQueue.length) * 100}%` }}></div>
                    </div>
                </div>
            </div>
        </div>
    );
};

const AnkiView: React.FC<AnkiViewProps> = ({ decks, cards, addCard, addDeck, updateCard, updateCards, deleteCard, deleteCards, updateDeck, deleteDeck, importAnkiData, requestConfirmation }) => {
  const [subView, setSubView] = useState<AnkiSubView>('decks');
  const [isAddDeckModalOpen, setIsAddDeckModalOpen] = useState(false);
  const [newDeckName, setNewDeckName] = useState('');
  const [parentDeckId, setParentDeckId] = useState<string | undefined>();
  const [editingDeck, setEditingDeck] = useState<Deck | null>(null);
  const [editingCard, setEditingCard] = useState<Card | null>(null);
  const [reviewQueue, setReviewQueue] = useState<Card[]>([]);
  const [reviewSummary, setReviewSummary] = useState<{ count: number } | null>(null);

  const importFileRef = useRef<HTMLInputElement>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState('');
  
  // States for Browse view
  const [browseFilters, setBrowseFilters] = useState({
      search: '',
      status: 'all',
      deck: 'all',
      tag: 'all',
      date: 'all',
  });
  const [browseSort, setBrowseSort] = useState<{ key: string; direction: string }>({ key: 'createdAt', direction: 'desc' });
  const [selectedBrowseCards, setSelectedBrowseCards] = useState<string[]>([]);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [toolsMenuOpen, setToolsMenuOpen] = useState(false);
  const toolsMenuRef = useRef<HTMLDivElement>(null);


  const getDescendantIds = useCallback((deckId: string): string[] => {
    const ids = new Set([deckId]);
    const queue = [deckId];
    let i = 0;
    while(i < queue.length) {
      const currentId = queue[i];
      i++;
      decks.forEach(d => {
        if (d.parentId === currentId && !ids.has(d.id)) {
          ids.add(d.id);
          queue.push(d.id);
        }
      });
    }
    return Array.from(ids);
  }, [decks]);
  
  const decksWithStats = useMemo((): DeckWithStats[] => {
      const now = new Date();
      
      const statsMap: Record<string, { newCount: number, learningCount: number, dueCount: number }> = {};
      decks.forEach(d => {
          statsMap[d.id] = { newCount: 0, learningCount: 0, dueCount: 0 };
      });

      cards.forEach(card => {
          if (card.suspended) return;
          if (!statsMap[card.deckId]) return;

          const dueDate = new Date(card.dueDate);
          if (card.reps === 0) {
              statsMap[card.deckId].newCount++;
          } else if (dueDate <= now) {
              if (card.interval < 1) { // Learning cards are due today
                  statsMap[card.deckId].learningCount++;
              } else { // Review cards
                  statsMap[card.deckId].dueCount++;
              }
          }
      });

      const aggregateStats = (deckId: string, visited: Set<string>): { totalNew: number, totalLearning: number, totalDue: number } => {
          if (visited.has(deckId)) {
             return { totalNew: 0, totalLearning: 0, totalDue: 0 }; // Avoid circular dependencies
          }
          visited.add(deckId);

          const children = decks.filter(d => d.parentId === deckId);
          let totalNew = statsMap[deckId].newCount;
          let totalLearning = statsMap[deckId].learningCount;
          let totalDue = statsMap[deckId].dueCount;

          children.forEach(child => {
              const childStats = aggregateStats(child.id, visited);
              totalNew += childStats.totalNew;
              totalLearning += childStats.totalLearning;
              totalDue += childStats.totalDue;
          });
          
          statsMap[deckId] = { newCount: totalNew, learningCount: totalLearning, dueCount: totalDue };
          
          return { totalNew, totalLearning, totalDue };
      };
      
      const rootDecksList = decks.filter(d => !d.parentId);
      rootDecksList.forEach(d => aggregateStats(d.id, new Set()));

      const deckMap = new Map<string, DeckWithStats>(decks.map(d => [d.id, { ...d, ...statsMap[d.id], children: [] as DeckWithStats[] }]));
      const finalRootDecks: DeckWithStats[] = [];

      decks.forEach(d => {
          const deckWithStat = deckMap.get(d.id)!;
          if (d.parentId && deckMap.has(d.parentId)) {
              deckMap.get(d.parentId)!.children.push(deckWithStat);
          } else {
              finalRootDecks.push(deckWithStat);
          }
      });
      
      const sortDecks = (deckList: DeckWithStats[]): DeckWithStats[] => {
        deckList.sort((a, b) => a.name.localeCompare(b.name));
        deckList.forEach(d => sortDecks(d.children));
        return deckList;
      };

    return sortDecks(finalRootDecks);
  }, [decks, cards]);
  
  const totalDueToday = useMemo(() => {
    return decksWithStats.reduce((acc, deck) => acc + deck.learningCount + deck.dueCount, 0);
  }, [decksWithStats]);

  const handleAddDeck = () => {
    const newDeck = addDeck({ name: newDeckName, parentId: parentDeckId });
    if (newDeck) {
      setIsAddDeckModalOpen(false);
      setNewDeckName('');
      setParentDeckId(undefined);
    }
  };

  const startReview = (deckId: string) => {
    const deckIds = getDescendantIds(deckId);
    const deckIdSet = new Set(deckIds);
    const now = new Date();
    
    const cardsForReview = cards.filter(c => 
        !c.suspended &&
        deckIdSet.has(c.deckId) &&
        (c.reps === 0 || new Date(c.dueDate) <= now)
    );
    
    // Simple sort: new cards first, then due cards
    cardsForReview.sort((a, b) => {
        if (a.reps === 0 && b.reps !== 0) return -1;
        if (a.reps !== 0 && b.reps === 0) return 1;
        return new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime();
    });

    if (cardsForReview.length === 0) {
        alert("Không có thẻ mới hoặc thẻ cần ôn tập trong bộ này.");
        return;
    }
    
    setReviewQueue(cardsForReview.slice(0, 20)); // Limit session size
    setSubView('review');
  };
  
  const handleRenameDeck = (deck: Deck) => {
      const newName = prompt("Nhập tên mới cho bộ thẻ:", deck.name);
      if (newName && newName.trim()) {
          updateDeck({ ...deck, name: newName.trim() });
      }
  };
  
  const handleDeleteDeck = (deck: Deck) => {
      requestConfirmation(
        'Xác nhận xóa bộ thẻ',
        <p>Bạn có chắc muốn xóa bộ thẻ "<strong>{deck.name}</strong>"?<br/>Tất cả các thẻ và bộ thẻ con bên trong cũng sẽ bị xóa vĩnh viễn.</p>,
        () => deleteDeck(deck.id)
      );
  };
  
  const handleDownloadTemplate = async () => {
    setIsSyncing(true);
    setSyncMessage('Đang tạo file mẫu...');
    try {
        await generateAnkiTemplateDocx();
    } catch (error) {
        console.error("Failed to generate DOCX template:", error);
        alert("Lỗi khi tạo file mẫu.");
    } finally {
        setIsSyncing(false);
        setSyncMessage('');
    }
  };
  
  const handleExportAnkiData = useCallback(async () => {
    setIsSyncing(true);
    setSyncMessage('Đang xuất dữ liệu ra file Word...');
    try {
        await exportAnkiDataToDocx(decks, cards);
    } catch (error) {
        console.error("Failed to export Anki data to DOCX:", error);
        alert("Lỗi khi xuất file Word.");
    } finally {
        setIsSyncing(false);
        setSyncMessage('');
    }
  }, [decks, cards]);

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const resetInput = () => { if (importFileRef.current) importFileRef.current.value = ""; };

    if (file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || file.name.toLowerCase().endsWith('.docx')) {
        alert('Tệp Word (.docx) không được hỗ trợ trực tiếp. Vui lòng mở tệp của bạn, chọn "Lưu thành" (Save As) và chọn định dạng PDF, sau đó tải lên tệp PDF đó.');
        resetInput();
        return;
    }

    setIsSyncing(true);
    setSyncMessage('Đang đọc và phân tích file...');

    try {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onloadend = async () => {
            try {
                const base64DataUrl = reader.result as string;
                const [header, base64Data] = base64DataUrl.split(',');
                const mimeType = header.split(':')[1].split(';')[0];

                const supportedMimeTypes = ['application/pdf', 'text/plain', 'text/markdown'];
                if (!supportedMimeTypes.includes(mimeType)) {
                    throw new Error(`Loại tệp không được hỗ trợ: ${file.name}. Vui lòng chỉ tải lên tệp PDF, TXT, hoặc Markdown.`);
                }

                const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
                setSyncMessage('AI đang xử lý... Việc này có thể mất vài phút.');

                const prompt = `Phân tích tệp tài liệu đính kèm. Tệp chứa hai bảng: "Decks" và "Cards". Trích xuất dữ liệu từ các bảng này và trả về dưới dạng JSON theo schema đã cho.
                - Với bảng 'Decks', cột 'name' có thể dùng '::' để tạo bộ thẻ con.
                - Với bảng 'Cards', ánh xạ cột 'deckName' tới bộ thẻ tương ứng. Bỏ qua các hàng trống. Chuyển đổi cột 'tags' từ chuỗi phẩy cách thành mảng chuỗi.`;
                
                const response = await ai.models.generateContent({
                    model: 'gemini-2.5-flash',
                    contents: { parts: [{ inlineData: { mimeType, data: base64Data } }, { text: prompt }] },
                    config: {
                        responseMimeType: 'application/json',
                        responseSchema: {
                            type: Type.OBJECT, properties: {
                                decks: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { name: { type: Type.STRING }, description: { type: Type.STRING } }}},
                                cards: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: {
                                    deckName: { type: Type.STRING }, cardType: { type: Type.STRING }, front: { type: Type.STRING }, back: { type: Type.STRING },
                                    vocabularyWord: { type: Type.STRING }, definition: { type: Type.STRING }, cloze: { type: Type.STRING }, phonetic: { type: Type.STRING },
                                    example: { type: Type.STRING }, synonymsAntonyms: { type: Type.STRING }, tags: { type: Type.STRING, description: "comma-separated tags" },
                                }}}
                            }
                        }
                    }
                });

                setSyncMessage('Đang xử lý dữ liệu từ AI...');
                const parsedJson = JSON.parse(response.text.trim());
                if (!parsedJson.decks || !parsedJson.cards) throw new Error("Dữ liệu trả về từ AI không hợp lệ.");

                const newDecks: Deck[] = [];
                const deckNameIdMap = new Map<string, string>();
                
                const createNestedDecks = (name: string): string => {
                    if (deckNameIdMap.has(name)) return deckNameIdMap.get(name)!;
                    const parts = name.split('::');
                    let currentParentId: string | undefined = undefined;
                    let currentPath = '';

                    for (const part of parts) {
                        currentPath = currentPath ? `${currentPath}::${part}` : part;
                        if (deckNameIdMap.has(currentPath)) {
                            currentParentId = deckNameIdMap.get(currentPath);
                        } else {
                            const newDeck: Deck = {
                                id: Date.now().toString() + Math.random(), name: currentPath, parentId: currentParentId,
                                description: parts.length === 1 ? parsedJson.decks.find((d: any) => d.name === currentPath)?.description || '' : ''
                            };
                            newDecks.push(newDeck);
                            deckNameIdMap.set(currentPath, newDeck.id);
                            currentParentId = newDeck.id;
                        }
                    }
                    return currentParentId!;
                };

                parsedJson.decks.forEach((d: any) => createNestedDecks(d.name));

                const now = new Date().toISOString();
                const newCards: Card[] = parsedJson.cards.map((c: any) => {
                    const deckId = createNestedDecks(c.deckName);
                    return {
                        id: Date.now().toString() + Math.random(), deckId, cardType: c.cardType,
                        front: c.front || '', back: c.back || '',
                        vocabularyWord: c.vocabularyWord || '', definition: c.definition || '',
                        cloze: c.cloze || '', phonetic: c.phonetic || '', example: c.example || '',
                        synonymsAntonyms: c.synonymsAntonyms || '',
                        tags: c.tags ? c.tags.split(',').map((t: string) => t.trim()).filter(Boolean) : [],
                        dueDate: now, interval: 0, easeFactor: 2.5, reps: 0,
                        suspended: false, createdAt: now, updatedAt: now,
                    };
                });
                
                requestConfirmation(
                    'Xác nhận nhập dữ liệu',
                    <p>Hành động này sẽ <strong>THAY THẾ TOÀN BỘ</strong> dữ liệu Anki hiện tại của bạn. <br/>Tìm thấy <strong>{newDecks.length} bộ thẻ</strong> và <strong>{newCards.length} thẻ</strong>. Bạn có muốn tiếp tục?</p>,
                    () => {
                        importAnkiData({ decks: newDecks, cards: newCards });
                        setSyncMessage(`Nhập thành công ${newDecks.length} bộ thẻ và ${newCards.length} thẻ!`);
                        setTimeout(() => setIsSyncing(false), 2000);
                    },
                    { confirmText: 'Nhập & Ghi đè', confirmColor: 'bg-yellow-600 hover:bg-yellow-700' }
                );

            } catch (error) {
                console.error("Error parsing file with AI:", error);
                const errorMessage = error instanceof Error ? error.message : 'Một lỗi không xác định đã xảy ra.';
                alert(`Đã có lỗi xảy ra: ${errorMessage}`);
                setIsSyncing(false);
            } finally {
                resetInput();
            }
        };
        reader.onerror = (error) => {
            console.error("Error reading file:", error);
            alert("Không thể đọc tệp đã chọn.");
            setIsSyncing(false);
            resetInput();
        };

    } catch (error) {
        console.error("Error initiating file read:", error);
        alert(`Đã có lỗi xảy ra: ${error instanceof Error ? error.message : 'Một lỗi không xác định đã xảy ra.'}`);
        setIsSyncing(false);
        resetInput();
    }
  };

  const allTags = useMemo(() => {
    const tagsSet = new Set<string>();
    cards.forEach(card => card.tags?.forEach(tag => tagsSet.add(tag)));
    return Array.from(tagsSet).sort();
  }, [cards]);
  
  const filteredBrowseCards = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfTomorrow = new Date(startOfToday);
    startOfTomorrow.setDate(startOfTomorrow.getDate() + 1);

    const deckIdSet = browseFilters.deck === 'all' ? null : new Set(getDescendantIds(browseFilters.deck));

    return cards
        .filter(card => {
            if (browseFilters.search && !(
                card.front.toLowerCase().includes(browseFilters.search.toLowerCase()) ||
                card.back.toLowerCase().includes(browseFilters.search.toLowerCase()) ||
                card.vocabularyWord?.toLowerCase().includes(browseFilters.search.toLowerCase())
            )) return false;
            
            if (deckIdSet && !deckIdSet.has(card.deckId)) return false;

            if (browseFilters.tag !== 'all' && !card.tags?.includes(browseFilters.tag)) return false;

            const dueDate = new Date(card.dueDate);
            switch (browseFilters.status) {
                case 'new': if (card.reps !== 0) return false; break;
                case 'learning': if (card.reps === 0 || card.interval >= 1) return false; break;
                case 'due': if (card.reps === 0 || dueDate > now) return false; break;
                case 'suspended': if (!card.suspended) return false; break;
            }
            
             switch (browseFilters.date) {
                case 'due': if (dueDate >= startOfTomorrow || dueDate < startOfToday) return false; break;
                case 'overdue': if (dueDate >= startOfToday) return false; break;
                case 'added_today':
                    const createdAt = new Date(card.createdAt);
                    if (createdAt < startOfToday || createdAt >= startOfTomorrow) return false;
                    break;
                case 'edited_today':
                    const updatedAt = new Date(card.updatedAt);
                    if (updatedAt < startOfToday || updatedAt >= startOfTomorrow) return false;
                    break;
            }

            return true;
        })
        .map(card => {
            const deck = decks.find(d => d.id === card.deckId);
            return { ...card, deckName: deck ? deck.name : 'Không xác định' };
        })
        .sort((a, b) => {
            const key = browseSort.key as keyof Card;
            const valA = a[key] || '';
            const valB = b[key] || '';
            const comparison = String(valA).localeCompare(String(valB));
            return browseSort.direction === 'asc' ? comparison : -comparison;
        });
  }, [cards, browseFilters, browseSort, decks, getDescendantIds]);

  const setBrowseSortKey = (key: keyof Card) => {
    setBrowseSort(prev => ({
        key,
        direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc'
    }));
  };
  
  const handleBulkAction = (action: string, payload?: any) => {
      if(selectedBrowseCards.length === 0) return;
      
      const now = new Date();
      const tomorrow = new Date();
      tomorrow.setDate(now.getDate() + 1);
      tomorrow.setHours(4, 0, 0, 0);

      switch(action) {
          case 'suspend': updateCards(selectedBrowseCards, { suspended: true }); break;
          case 'unsuspend': updateCards(selectedBrowseCards, { suspended: false }); break;
          case 'reschedule_new': updateCards(selectedBrowseCards, { reps: 0, interval: 0, easeFactor: 2.5, dueDate: now.toISOString() }); break;
          case 'reschedule_tomorrow': updateCards(selectedBrowseCards, { dueDate: tomorrow.toISOString() }); break;
          case 'change_deck': 
            if (payload) updateCards(selectedBrowseCards, { deckId: payload });
            else alert("Vui lòng chọn bộ thẻ đích.");
            break;
          case 'delete':
            requestConfirmation(
                `Xác nhận xóa ${selectedBrowseCards.length} thẻ`,
                'Hành động này không thể hoàn tác.',
                () => deleteCards(selectedBrowseCards),
                { confirmText: 'Xóa', confirmColor: 'bg-red-600 hover:bg-red-700' }
            );
            break;
      }
      setSelectedBrowseCards([]);
  };

  const renderView = () => {
    switch(subView) {
        case 'add':
            return <AddCardForm addCard={addCard} decks={decks} onCardAdded={() => setSubView('decks')} />;
        case 'review':
            return <ReviewSession reviewQueue={reviewQueue} updateCard={updateCard} onFinish={(count) => {
                setReviewSummary({ count });
                setSubView('decks');
            }} />;
        case 'browse':
            return <BrowseView 
                decks={decks} cards={cards} allTags={allTags} getDescendantIds={getDescendantIds}
                filteredCards={filteredBrowseCards} filters={browseFilters} setFilters={setBrowseFilters}
                sort={browseSort} setSort={setBrowseSortKey} isSelectMode={isSelectMode} setIsSelectMode={setIsSelectMode}
                selectedCards={selectedBrowseCards} setSelectedCards={setSelectedBrowseCards} onBulkAction={handleBulkAction}
            />;
        case 'decks':
        default:
            return (
                 <div className="bg-gray-800 p-6 rounded-lg shadow-xl space-y-4">
                    {reviewSummary && (
                        <div className="bg-green-900/50 border border-green-700 text-green-200 p-4 rounded-lg flex items-center justify-between">
                            <div className="flex items-center gap-3">
                                <CheckCircleIcon className="h-6 w-6"/>
                                <p>Chúc mừng! Bạn đã hoàn thành {reviewSummary.count} thẻ trong phiên ôn tập vừa rồi.</p>
                            </div>
                            <button onClick={() => setReviewSummary(null)} className="p-1 rounded-full hover:bg-green-500/20"><XIcon className="h-4 w-4" /></button>
                        </div>
                    )}
                    <div className="flex justify-between items-center">
                        <h3 className="text-xl font-bold">Các bộ thẻ</h3>
                        <button onClick={() => { setIsAddDeckModalOpen(true); setParentDeckId(undefined); }} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md flex items-center gap-2">
                            <PlusIcon /> Tạo bộ thẻ
                        </button>
                    </div>
                    {decks.length === 0 ? (
                        <div className="text-center py-12 border-2 border-dashed border-gray-700 rounded-lg">
                             <CollectionIcon className="mx-auto h-16 w-16 text-gray-600" />
                             <p className="mt-4 text-gray-400">Bạn chưa có bộ thẻ nào.</p>
                             <p className="text-sm text-gray-500">Hãy tạo bộ thẻ đầu tiên để bắt đầu thêm thẻ học.</p>
                        </div>
                    ) : (
                        <DecksList 
                            decksWithStats={decksWithStats}
                            selectedDeckId={editingDeck?.id || null}
                            setSelectedDeckId={(id) => {
                                if (id) startReview(id);
                            }}
                            settingsMenuDeckId={editingDeck?.id || null}
                            setSettingsMenuDeckId={(id) => setEditingDeck(id ? decks.find(d => d.id === id) || null : null)}
                            onRename={handleRenameDeck}
                            onOptions={(deck) => setEditingDeck(deck)}
                            onExport={() => {}}
                            onDelete={handleDeleteDeck}
                        />
                    )}
                     {totalDueToday > 0 && (
                        <div className="pt-4 border-t border-gray-700">
                             <button onClick={() => startReview(decks[0].id)} className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-md flex items-center justify-center gap-2 text-base">
                                <ClockIcon /> Ôn tập ngay ({totalDueToday} thẻ)
                             </button>
                        </div>
                    )}
                 </div>
            );
    }
  };

  return (
    <div className="space-y-6">
       <div className="bg-gray-800/50 p-2 rounded-lg flex items-center justify-between">
           <div className="flex items-center gap-2">
                <button onClick={() => setSubView('decks')} className={`px-4 py-2 text-sm font-medium rounded-md flex items-center gap-2 ${subView === 'decks' ? 'bg-indigo-600 text-white' : 'hover:bg-gray-700'}`}><CollectionIcon/> Bộ thẻ</button>
                <button onClick={() => setSubView('add')} className={`px-4 py-2 text-sm font-medium rounded-md flex items-center gap-2 ${subView === 'add' ? 'bg-indigo-600 text-white' : 'hover:bg-gray-700'}`}><PlusIcon/> Thêm thẻ</button>
                <button onClick={() => setSubView('browse')} className={`px-4 py-2 text-sm font-medium rounded-md flex items-center gap-2 ${subView === 'browse' ? 'bg-indigo-600 text-white' : 'hover:bg-gray-700'}`}><SearchIcon/> Duyệt thẻ</button>
           </div>
           <div className="relative" ref={toolsMenuRef}>
               <button onClick={() => setToolsMenuOpen(p => !p)} className="px-4 py-2 text-sm font-medium rounded-md flex items-center gap-2 hover:bg-gray-700"><DotsVerticalIcon /> Công cụ</button>
               {toolsMenuOpen && (
                   <div className="absolute right-0 mt-2 w-56 bg-gray-700 rounded-md shadow-lg z-10 border border-gray-600">
                       <button onClick={handleDownloadTemplate} className="w-full text-left px-4 py-2 text-sm hover:bg-gray-600 rounded-t-md">Tải về mẫu nhập liệu</button>
                       <button onClick={() => importFileRef.current?.click()} className="w-full text-left px-4 py-2 text-sm hover:bg-gray-600">Nhập từ File (.pdf)</button>
                       <button onClick={handleExportAnkiData} className="w-full text-left px-4 py-2 text-sm hover:bg-gray-600 rounded-b-md">Xuất ra File (.docx)</button>
                       <input type="file" ref={importFileRef} onChange={handleFileImport} className="hidden" accept=".pdf,.txt,.md" />
                   </div>
               )}
           </div>
       </div>
       {renderView()}
       
       {/* Modals */}
       {isAddDeckModalOpen && (
           <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50">
               <div className="bg-gray-800 p-6 rounded-lg w-full max-w-sm space-y-4">
                   <h3 className="font-bold text-lg">Tạo bộ thẻ mới</h3>
                   <input type="text" value={newDeckName} onChange={e => setNewDeckName(e.target.value)} className="w-full bg-gray-700 rounded-md p-2" placeholder="Tên bộ thẻ (VD: Y Khoa::Sinh lý)" autoFocus />
                   <div className="flex justify-end gap-2">
                       <button onClick={() => setIsAddDeckModalOpen(false)} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button>
                       <button onClick={handleAddDeck} className="bg-indigo-600 px-4 py-2 rounded-md">Thêm</button>
                   </div>
               </div>
           </div>
       )}
       {editingDeck && <DeckOptionsModal deck={editingDeck} onClose={() => setEditingDeck(null)} onSave={updateDeck} />}
       {editingCard && <EditCardModal card={editingCard} onSave={updateCard} onClose={() => setEditingCard(null)} />}
       {isSyncing && (
           <div className="fixed inset-0 bg-black/80 flex flex-col items-center justify-center z-[100] text-white">
                <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-indigo-400"></div>
                <p className="mt-4 text-lg">{syncMessage || 'Đang xử lý...'}</p>
           </div>
       )}
    </div>
  );
};

export default AnkiView;