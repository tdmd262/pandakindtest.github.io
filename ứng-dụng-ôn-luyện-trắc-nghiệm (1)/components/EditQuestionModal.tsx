import React, { useState, useEffect, useRef } from 'react';
import { produce } from 'immer';
import { Question, Subject, Lesson, Answer, QuestionType, SubQuestion, MultipleChoiceQuestion, MultipleSelectQuestion, TrueFalseQuestion, TrueFalseMultiQuestion, MatchingQuestion, FillInBlankQuestion, ReadingComprehensionQuestion } from '../types';
import { PlusIcon, TrashIcon, XIcon, CropIcon, UploadIcon, PencilIcon, ArrowRightIcon } from './Icons';
import MathInput from './MathInput';
import ImageCropModal from './ImageCropModal';
import SubQuestionModal, { getDefaultSubQuestion } from './SubQuestionModal';
import FormulaPaletteModal from './FormulaPaletteModal';

const difficultyLevels: Array<Question['difficulty']> = ['Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao'];

interface EditQuestionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (question: Question) => void;
  question: Question;
  subjects: Subject[];
  lessons: Lesson[];
}

const EditQuestionModal: React.FC<EditQuestionModalProps> = ({ isOpen, onClose, onSave, question, subjects, lessons }) => {
  // Common state
  const [questionType, setQuestionType] = useState<QuestionType>('multiple_choice');
  const [lessonId, setLessonId] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [explanation, setExplanation] = useState('');
  const [difficulty, setDifficulty] = useState<Question['difficulty']>('Thông hiểu');
  const [points, setPoints] = useState<number>(1);
  const [originalImageUrl, setOriginalImageUrl] = useState<string | undefined>();
  const [finalImageUrl, setFinalImageUrl] = useState<string | undefined>();

  // Type-specific state
  const [mcAnswers, setMcAnswers] = useState<Answer[]>([{text:''}, {text:''}]);
  const [mcCorrectAnswerIndex, setMcCorrectAnswerIndex] = useState(0);
  const [msAnswers, setMsAnswers] = useState<Answer[]>([{text:''}, {text:''}]);
  const [msCorrectAnswerIndices, setMsCorrectAnswerIndices] = useState<number[]>([]);
  const [tfCorrectAnswer, setTfCorrectAnswer] = useState(true);
  const [tfmStatements, setTfmStatements] = useState<string[]>(['']);
  const [tfmCorrectAnswers, setTfmCorrectAnswers] = useState<boolean[]>([true]);
  const [matchingPrompts, setMatchingPrompts] = useState<string[]>(['']);
  const [matchingAnswers, setMatchingAnswers] = useState<string[]>(['']);
  const [fibCorrectAnswers, setFibCorrectAnswers] = useState<string[]>(['']);
  const [readingSubQuestions, setReadingSubQuestions] = useState<SubQuestion[]>([]);

  // Modal/UI states
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isUrlLoading, setIsUrlLoading] = useState(false);
  const [isSubQuestionModalOpen, setIsSubQuestionModalOpen] = useState(false);
  const [editingSubQuestionIndex, setEditingSubQuestionIndex] = useState<number | null>(null);
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  const [formulaTarget, setFormulaTarget] = useState<{ ref: React.RefObject<HTMLTextAreaElement>, setter: (value: string | ((prev: string) => string)) => void } | null>(null);

  const questionTextRef = useRef<HTMLTextAreaElement>(null);
  const explanationRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen && question) {
        setQuestionType(question.type);
        setQuestionText(question.questionText);
        setExplanation(question.explanation || '');
        setDifficulty(question.difficulty);
        setPoints(question.points);
        setLessonId(question.lessonId);
        setFinalImageUrl(question.imageUrl);
        setOriginalImageUrl(question.imageUrl);
        setImageUrlInput('');

        // Reset all type-specific fields before populating the correct one
        setMcAnswers([{text:''}, {text:''}]);
        setMcCorrectAnswerIndex(0);
        setMsAnswers([{text:''}, {text:''}]);
        setMsCorrectAnswerIndices([]);
        setTfCorrectAnswer(true);
        setTfmStatements(['']);
        setTfmCorrectAnswers([true]);
        setMatchingPrompts(['']);
        setMatchingAnswers(['']);
        setFibCorrectAnswers(['']);
        setReadingSubQuestions([]);

        switch (question.type) {
            case 'multiple_choice':
                setMcAnswers(question.answers.map(a => ({...a})));
                setMcCorrectAnswerIndex(question.correctAnswerIndex);
                break;
            case 'multiple_select':
                setMsAnswers(question.answers.map(a => ({...a})));
                setMsCorrectAnswerIndices([...question.correctAnswerIndices]);
                break;
            case 'true_false':
                setTfCorrectAnswer(question.correctAnswer);
                break;
            case 'true_false_multi':
                setTfmStatements([...question.statements]);
                setTfmCorrectAnswers([...question.correctAnswers]);
                break;
            case 'matching':
                setMatchingPrompts([...question.prompts]);
                setMatchingAnswers([...question.answers]);
                break;
            case 'fill_in_blank':
                setFibCorrectAnswers(question.correctAnswers.map(ansArr => ansArr.join('; ')));
                break;
            case 'reading_comprehension':
                setReadingSubQuestions(JSON.parse(JSON.stringify(question.subQuestions)));
                break;
        }
    }
  }, [isOpen, question]);
  
  // Image Handlers
    const handleImageSelected = (file: File | Blob | null) => {
        if (!file) return;

        if (!file.type.startsWith('image/')) {
        alert('Tệp không phải là hình ảnh hợp lệ.');
        return;
        }
        if (file.size > 2 * 1024 * 1024) { // 2MB limit
        alert('Kích thước ảnh không được vượt quá 2MB.');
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

    const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        handleImageSelected(file);
        if (e.target) e.target.value = ""; // Allow re-uploading the same file
    };
    
    const handleUrlUpload = async () => {
        if (!imageUrlInput.trim()) {
        alert('Vui lòng nhập URL hình ảnh.');
        return;
        }
        setIsUrlLoading(true);
        try {
        const response = await fetch(imageUrlInput);
        if (!response.ok) {
            throw new Error(`Không thể tải ảnh. Mã lỗi: ${response.status}`);
        }
        const blob = await response.blob();
        handleImageSelected(blob);
        } catch (error) {
        console.error('Lỗi khi tải ảnh từ URL:', error);
        alert(`Không thể tải ảnh từ URL. Link có thể không hợp lệ hoặc bị chặn bởi chính sách CORS. Vui lòng thử tải ảnh về máy và upload thủ công.`);
        } finally {
        setIsUrlLoading(false);
        }
    };

    const handlePaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
        const items = event.clipboardData.items;
        for (let i = 0; i < items.length; i++) {
        if (items[i].type.startsWith('image/')) {
            const file = items[i].getAsFile();
            if (file) {
            event.preventDefault();
            handleImageSelected(file);
            return;
            }
        }
        }
    };

    const handleCropComplete = (croppedImageUrl: string) => {
        setFinalImageUrl(croppedImageUrl);
        setIsCropModalOpen(false);
    };

    const handleRemoveImage = () => {
        setOriginalImageUrl(undefined);
        setFinalImageUrl(undefined);
        if (fileInputRef.current) fileInputRef.current.value = "";
    };

  // Handlers (copied and adapted from AddQuestionsView)
  const handleMcAnswerChange = (index: number, text: string) => setMcAnswers(produce(draft => { draft[index].text = text; }));
  const handleAddMcAnswer = () => setMcAnswers(produce(draft => { draft.push({ text: '' }); }));
  const handleRemoveMcAnswer = (index: number) => {
    if (mcAnswers.length <= 2) { alert('Phải có ít nhất 2 đáp án.'); return; }
    setMcAnswers(produce(draft => { draft.splice(index, 1); }));
    if (mcCorrectAnswerIndex === index) setMcCorrectAnswerIndex(0);
    else if (mcCorrectAnswerIndex > index) setMcCorrectAnswerIndex(prev => prev - 1);
  };
  
  const handleMsAnswerChange = (index: number, text: string) => setMsAnswers(produce(draft => { draft[index].text = text; }));
  const handleAddMsAnswer = () => setMsAnswers(produce(draft => { draft.push({ text: '' }); }));
  const handleRemoveMsAnswer = (index: number) => {
    if (msAnswers.length <= 2) { alert('Phải có ít nhất 2 đáp án.'); return; }
    setMsAnswers(produce(draft => { draft.splice(index, 1); }));
    setMsCorrectAnswerIndices(prev => prev.filter(i => i !== index).map(i => i > index ? i - 1 : i));
  };
  const handleMsIndexChange = (index: number) => setMsCorrectAnswerIndices(produce(draft => {
      const pos = draft.indexOf(index);
      if (pos > -1) draft.splice(pos, 1);
      else draft.push(index);
  }));

  const handleTfmStatementChange = (index: number, text: string) => setTfmStatements(produce(draft => { draft[index] = text; }));
  const handleTfmCorrectAnswerChange = (index: number, value: boolean) => setTfmCorrectAnswers(produce(draft => { draft[index] = value; }));
  const handleAddTfmStatement = () => {
      setTfmStatements(produce(draft => { draft.push(''); }));
      setTfmCorrectAnswers(produce(draft => { draft.push(true); }));
  };
  const handleRemoveTfmStatement = (index: number) => {
      if (tfmStatements.length <= 1) return;
      setTfmStatements(produce(draft => { draft.splice(index, 1); }));
      setTfmCorrectAnswers(produce(draft => { draft.splice(index, 1); }));
  };

  const handleMatchingChange = (type: 'prompt' | 'answer', index: number, text: string) => {
      const setter = type === 'prompt' ? setMatchingPrompts : setMatchingAnswers;
      setter(produce(draft => { draft[index] = text; }));
  };
  const handleAddMatchingPair = () => {
      setMatchingPrompts(produce(draft => { draft.push(''); }));
      setMatchingAnswers(produce(draft => { draft.push(''); }));
  };
  const handleRemoveMatchingPair = (index: number) => {
      if (matchingPrompts.length <= 1) return;
      setMatchingPrompts(produce(draft => { draft.splice(index, 1); }));
      setMatchingAnswers(produce(draft => { draft.splice(index, 1); }));
  };
  
  const handleFibChange = (index: number, text: string) => setFibCorrectAnswers(produce(draft => { draft[index] = text; }));
  const handleAddFib = () => setFibCorrectAnswers(produce(draft => { draft.push(''); }));
  const handleRemoveFib = (index: number) => {
      if(fibCorrectAnswers.length <= 1) return;
      setFibCorrectAnswers(produce(draft => { draft.splice(index, 1); }));
  };
  
  const handleSaveSubQuestion = (sq: SubQuestion) => {
      if (editingSubQuestionIndex !== null) {
          setReadingSubQuestions(produce(draft => { draft[editingSubQuestionIndex] = sq; }));
      } else {
          setReadingSubQuestions(produce(draft => { draft.push(sq); }));
      }
      setIsSubQuestionModalOpen(false);
      setEditingSubQuestionIndex(null);
  };
  const handleRemoveSubQuestion = (index: number) => {
      setReadingSubQuestions(produce(draft => { draft.splice(index, 1); }));
  };

    const handleSave = () => {
        if (!lessonId) { alert('Vui lòng chọn một bài học.'); return; }
        
        let questionData: Question | null = null;
        const baseData = { id: question.id, lessonId, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
        
        try {
            switch (questionType) {
                case 'multiple_choice':
                    if (mcAnswers.some(a => !a.text.trim())) throw new Error("Vui lòng điền tất cả các đáp án trắc nghiệm.");
                    questionData = { ...baseData, type: 'multiple_choice', answers: mcAnswers, correctAnswerIndex: mcCorrectAnswerIndex };
                    break;
                case 'multiple_select':
                    if (msAnswers.some(a => !a.text.trim())) throw new Error("Vui lòng điền tất cả các đáp án.");
                    if (msCorrectAnswerIndices.length === 0) throw new Error("Vui lòng chọn ít nhất một đáp án đúng.");
                    questionData = { ...baseData, type: 'multiple_select', answers: msAnswers, correctAnswerIndices: msCorrectAnswerIndices };
                    break;
                case 'true_false':
                     questionData = { ...baseData, type: 'true_false', correctAnswer: tfCorrectAnswer };
                     break;
                case 'true_false_multi':
                    if (tfmStatements.some(s => !s.trim())) throw new Error("Vui lòng điền tất cả các mệnh đề.");
                    questionData = { ...baseData, type: 'true_false_multi', statements: tfmStatements, correctAnswers: tfmCorrectAnswers };
                    break;
                case 'matching':
                    if (matchingPrompts.some(p => !p.trim()) || matchingAnswers.some(a => !a.trim()) || matchingPrompts.length !== matchingAnswers.length) throw new Error("Cột A và Cột B phải có cùng số lượng mục và không được để trống.");
                    const correctPairs = matchingPrompts.map((prompt, i) => ({ prompt, answer: matchingAnswers[i] }));
                    questionData = { ...baseData, type: 'matching', prompts: [...matchingPrompts], answers: [...matchingAnswers], correctPairs };
                    break;
                case 'fill_in_blank':
                     const answers = fibCorrectAnswers.map(ans => ans.split(';').map(a => a.trim())).filter(arr => arr.length > 0 && arr[0] !== '');
                     if (answers.length === 0) throw new Error("Vui lòng cung cấp ít nhất một đáp án đúng cho ô trống.");
                    questionData = { ...baseData, type: 'fill_in_blank', correctAnswers: answers };
                    break;
                case 'reading_comprehension':
                    if (readingSubQuestions.length === 0) throw new Error("Vui lòng thêm ít nhất một câu hỏi con cho bài đọc hiểu.");
                    const totalPoints = readingSubQuestions.reduce((sum, sq) => sum + (sq.points || 0), 0);
                    questionData = { ...baseData, points: totalPoints, type: 'reading_comprehension', subQuestions: readingSubQuestions };
                    break;
            }
    
            if (questionData) {
                onSave(questionData);
            }
        } catch (error) {
            alert(`Đã xảy ra lỗi: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
        }
    };

    const renderQuestionTypeSpecificFields = () => {
        // This function's content is identical to the one in AddQuestionsView.tsx
        // It renders different form fields based on the selected `questionType`.
        switch (questionType) {
            case 'multiple_choice':
              return <div className="space-y-3">{mcAnswers.map((answer, index) => <div key={index} className="flex items-center gap-3"><label className="flex-grow flex items-center gap-3 p-3 rounded-md border-2 border-transparent bg-gray-700 has-[:checked]:bg-indigo-900/50 has-[:checked]:border-indigo-500 transition-all cursor-pointer"><input type="radio" name="mc-correct" checked={mcCorrectAnswerIndex === index} onChange={() => setMcCorrectAnswerIndex(index)} className="h-5 w-5 shrink-0 text-indigo-600 focus:ring-indigo-500 border-gray-500 bg-gray-800" /><input type="text" value={answer.text} onChange={e => handleMcAnswerChange(index, e.target.value)} placeholder={`Đáp án ${String.fromCharCode(65 + index)}`} className="w-full bg-transparent p-0 border-0 focus:ring-0 text-gray-100 placeholder-gray-400" /></label><button type="button" onClick={() => handleRemoveMcAnswer(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20 shrink-0"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddMcAnswer} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm đáp án</button></div>;
            case 'multiple_select':
              return <div className="space-y-3">{msAnswers.map((answer, index) => <div key={index} className="flex items-center gap-3"><label className="flex-grow flex items-center gap-3 p-3 rounded-md border-2 border-transparent bg-gray-700 has-[:checked]:bg-indigo-900/50 has-[:checked]:border-indigo-500 transition-all cursor-pointer"><input type="checkbox" checked={msCorrectAnswerIndices.includes(index)} onChange={() => handleMsIndexChange(index)} className="h-5 w-5 shrink-0 rounded text-indigo-600 focus:ring-indigo-500 border-gray-500 bg-gray-800" /><input type="text" value={answer.text} onChange={e => handleMsAnswerChange(index, e.target.value)} placeholder={`Đáp án ${String.fromCharCode(65 + index)}`} className="w-full bg-transparent p-0 border-0 focus:ring-0 text-gray-100 placeholder-gray-400" /></label><button type="button" onClick={() => handleRemoveMsAnswer(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20 shrink-0"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddMsAnswer} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm đáp án</button></div>;
            case 'true_false':
              return <div className="flex gap-4"><label className="flex items-center gap-2"><input type="radio" name="tf-correct" checked={tfCorrectAnswer} onChange={() => setTfCorrectAnswer(true)} /> Đúng</label><label className="flex items-center gap-2"><input type="radio" name="tf-correct" checked={!tfCorrectAnswer} onChange={() => setTfCorrectAnswer(false)} /> Sai</label></div>;
            case 'true_false_multi':
              return <div className="space-y-3">{tfmStatements.map((stmt, index) => <div key={index} className="flex items-start gap-3 p-2 bg-gray-700/50 rounded"><div className="flex-grow"><textarea value={stmt} onChange={e => handleTfmStatementChange(index, e.target.value)} placeholder={`Mệnh đề ${index+1}`} className="w-full bg-gray-600 p-2 rounded text-sm" rows={2}/></div><div className="flex flex-col gap-1 text-sm"><label className="flex items-center gap-2"><input type="radio" name={`tfm-correct-${index}`} checked={tfmCorrectAnswers[index]} onChange={() => handleTfmCorrectAnswerChange(index, true)} /> Đúng</label><label className="flex items-center gap-2"><input type="radio" name={`tfm-correct-${index}`} checked={!tfmCorrectAnswers[index]} onChange={() => handleTfmCorrectAnswerChange(index, false)} /> Sai</label></div><button type="button" onClick={() => handleRemoveTfmStatement(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddTfmStatement} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm mệnh đề</button></div>;
            case 'matching':
                return (
                  <div className="space-y-3">
                    <div className="grid grid-cols-[1fr_1fr_auto] gap-x-4 items-center">
                      <h4 className="font-semibold text-sm text-gray-300">Cột A (Vế nối)</h4>
                      <h4 className="font-semibold text-sm text-gray-300">Cột B (Vế được nối)</h4>
                      <div /> {/* Placeholder for alignment */}
                    </div>
                    <div className="space-y-2">
                      {matchingPrompts.map((_, index) => (
                        <div key={index} className="grid grid-cols-[1fr_1fr_auto] gap-x-4 items-start">
                          <textarea
                            value={matchingPrompts[index]}
                            onChange={e => handleMatchingChange('prompt', index, e.target.value)}
                            placeholder={`Nội dung cột A, dòng ${index + 1}`}
                            className="w-full bg-gray-700 p-2 rounded text-sm min-h-[40px] resize-y"
                            rows={1}
                          />
                          <textarea
                            value={matchingAnswers[index]}
                            onChange={e => handleMatchingChange('answer', index, e.target.value)}
                            placeholder={`Nội dung cột B, dòng ${index + 1}`}
                            className="w-full bg-gray-700 p-2 rounded text-sm min-h-[40px] resize-y"
                            rows={1}
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveMatchingPair(index)}
                            className="p-2 text-red-400 rounded-full hover:bg-red-500/20 mt-1"
                            aria-label={`Xóa cặp ${index + 1}`}
                          >
                            <TrashIcon className="h-5 w-5" />
                          </button>
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={handleAddMatchingPair}
                      className="text-sm text-indigo-400 hover:underline flex items-center gap-1"
                    >
                      <PlusIcon className="h-4 w-4" /> Thêm cặp nối
                    </button>
                  </div>
                );
            case 'fill_in_blank':
              return <div className="space-y-3"><p className="text-xs text-gray-400">Trong Nội dung câu hỏi, sử dụng `[____]` để đánh dấu ô trống. Với mỗi ô trống, thêm một dòng đáp án bên dưới. Nếu có nhiều đáp án đúng, phân cách bằng dấu `;`.</p>{fibCorrectAnswers.map((ans, index) => <div key={index} className="flex items-center gap-3"><input type="text" value={ans} onChange={e => handleFibChange(index, e.target.value)} placeholder={`Đáp án cho ô trống ${index+1}`} className="w-full bg-gray-700 p-2 rounded" /><button type="button" onClick={() => handleRemoveFib(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddFib} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm ô trống</button></div>;
            case 'reading_comprehension':
              return <div className="space-y-3"><div className="space-y-2">{readingSubQuestions.map((sq, i) => <div key={i} className="flex justify-between items-center bg-gray-700/50 p-2 rounded"><p className="truncate text-sm">{i+1}. {sq.questionText}</p><div><button type="button" onClick={() => { setEditingSubQuestionIndex(i); setIsSubQuestionModalOpen(true); }} className="p-1"><PencilIcon /></button><button type="button" onClick={() => handleRemoveSubQuestion(i)} className="p-1 text-red-400"><TrashIcon /></button></div></div>)}</div><button type="button" onClick={() => { setEditingSubQuestionIndex(null); setIsSubQuestionModalOpen(true); }} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm câu hỏi con</button></div>;
            default:
                return null;
        }
    }
    
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 p-6 rounded-lg w-full max-w-4xl h-[95vh] flex flex-col space-y-4">
        <div className="flex justify-between items-center">
            <h3 className="font-bold text-xl">Chỉnh sửa câu hỏi chi tiết</h3>
            <button onClick={onClose} className="p-2 rounded-full hover:bg-gray-700"><XIcon /></button>
        </div>
        
        <div className="flex-grow overflow-y-auto pr-4 -mr-4 space-y-6">
            {/* Classification */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Môn học & Bài học</label>
                    <select value={lessonId} onChange={e => setLessonId(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required>
                        {subjects.map(s => (
                            <optgroup key={s.id} label={s.name}>
                                {lessons.filter(l => l.subjectId === s.id).map(l => (
                                    <option key={l.id} value={l.id}>{l.name}</option>
                                ))}
                            </optgroup>
                        ))}
                    </select>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Loại câu hỏi</label>
                    <select disabled value={questionType} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3 disabled:opacity-70 disabled:cursor-not-allowed">
                        <option value="multiple_choice">Trắc nghiệm (1 đáp án)</option>
                        <option value="multiple_select">Trắc nghiệm (Nhiều đáp án)</option>
                        <option value="true_false">Đúng/Sai</option>
                        <option value="true_false_multi">Đúng/Sai (Nhiều mệnh đề)</option>
                        <option value="matching">Nối cột</option>
                        <option value="fill_in_blank">Điền vào chỗ trống</option>
                        <option value="reading_comprehension">Đọc hiểu</option>
                    </select>
                </div>
            </div>

            {/* Content & Image */}
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
                <div className="lg:col-span-3">
                    <MathInput 
                        label={questionType === 'reading_comprehension' ? 'Nội dung đoạn văn' : 'Nội dung câu hỏi'} 
                        value={questionText} 
                        onChange={setQuestionText} 
                        onOpenPalette={() => {}} 
                        textareaRef={questionTextRef} 
                        rows={questionType === 'reading_comprehension' ? 10 : 4} 
                    />
                </div>
                <div className="lg:col-span-2 space-y-2">
                    <label className="block text-sm font-medium text-gray-300 mb-1">Hình ảnh (tùy chọn)</label>
                    <div className="flex flex-col items-center justify-center gap-4 p-4 border-2 border-dashed border-gray-600 rounded-lg h-full">
                        {finalImageUrl ? (
                            <div className="text-center">
                                <img src={finalImageUrl} alt="Xem trước" className="max-h-32 object-contain rounded-md border border-gray-600 mx-auto" />
                                <div className="flex items-center gap-2 mt-2">
                                    <button type="button" onClick={() => setIsCropModalOpen(true)} className="flex items-center gap-1 text-xs bg-gray-600 hover:bg-gray-500 px-2 py-1 rounded-md"><CropIcon /> Cắt lại</button>
                                    <button type="button" onClick={handleRemoveImage} className="flex items-center gap-1 text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa ảnh</button>
                                </div>
                            </div>
                        ) : (
                            <>
                                <UploadIcon className="h-10 w-10 text-gray-500" />
                                <button type="button" onClick={() => setIsUploadModalOpen(true)} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-md text-sm">Tải ảnh lên</button>
                                <p className="text-xs text-gray-500">Hỗ trợ tải tệp, dán link & Ctrl+V. Tối đa 2MB.</p>
                            </>
                        )}
                    </div>
                </div>
            </div>


            {/* Answers */}
            <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Đáp án & Cấu hình</label>
                <div className="bg-gray-900/50 p-4 rounded-md space-y-4">
                    {renderQuestionTypeSpecificFields()}
                </div>
            </div>

            {/* Explanation */}
            <MathInput label="Lời giải thích" value={explanation} onChange={setExplanation} onOpenPalette={() => {}} textareaRef={explanationRef} rows={3} />
            
             {/* Metadata */}
             <div className="grid grid-cols-2 gap-4">
                <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Mức độ</label>
                    <select value={difficulty} onChange={e => setDifficulty(e.target.value as any)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3">
                        {difficultyLevels.map(d => <option key={d} value={d}>{d}</option>)}
                    </select>
                </div>
                <div>
                    <label className="block text-sm font-medium text-gray-300 mb-1">Điểm</label>
                    <input type="number" value={points} onChange={e => setPoints(parseFloat(e.target.value) || 1)} step="any" min="0" className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" disabled={questionType === 'reading_comprehension'} />
                </div>
            </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
            <button type="button" onClick={onClose} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button>
            <button type="button" onClick={handleSave} className="bg-indigo-600 px-4 py-2 rounded-md">Lưu thay đổi</button>
        </div>
      </div>
       {isSubQuestionModalOpen && <SubQuestionModal subQuestion={editingSubQuestionIndex !== null ? readingSubQuestions[editingSubQuestionIndex] : null} onSave={handleSaveSubQuestion} onClose={() => { setIsSubQuestionModalOpen(false); setEditingSubQuestionIndex(null); }} />}
       {isCropModalOpen && originalImageUrl && <ImageCropModal imageUrl={originalImageUrl} onClose={() => setIsCropModalOpen(false)} onCropComplete={handleCropComplete} />}
        {isUploadModalOpen && (
            <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60] p-4">
              <div className="bg-gray-900 border border-indigo-500 p-6 rounded-lg w-full max-w-lg space-y-4" onPaste={handlePaste}>
                <div className="flex justify-between items-center">
                    <h3 className="font-bold text-lg">Thêm hình ảnh</h3>
                    <button onClick={() => setIsUploadModalOpen(false)} className="p-1 rounded-full hover:bg-gray-700"><XIcon /></button>
                </div>
                
                <div className="bg-gray-800 p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer hover:border-indigo-500 transition-colors" onClick={() => fileInputRef.current?.click()}>
                    <p className="font-semibold">Dán ảnh (Ctrl+V) hoặc nhấp để chọn tệp</p>
                    <p className="text-sm text-gray-400 mt-1">Tối đa 2MB</p>
                </div>
                <input type="file" ref={fileInputRef} onChange={handleFileSelect} className="hidden" accept="image/*" />

                <div className="flex items-center gap-4">
                    <hr className="flex-grow border-gray-600"/>
                    <span className="text-gray-500 text-sm">HOẶC</span>
                    <hr className="flex-grow border-gray-600"/>
                </div>

                <div>
                    <label htmlFor="imageUrlInputEdit" className="block text-sm font-medium text-gray-300 mb-1">
                        Dán link ảnh vào đây
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="imageUrlInputEdit"
                            type="url"
                            value={imageUrlInput}
                            onChange={(e) => setImageUrlInput(e.target.value)}
                            placeholder="https://example.com/image.png"
                            className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2"
                        />
                        <button onClick={handleUrlUpload} disabled={isUrlLoading} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500 disabled:cursor-wait shrink-0">
                            {isUrlLoading ? '...' : 'Tải'}
                        </button>
                    </div>
                </div>
              </div>
            </div>
        )}
    </div>
  );
};

export default EditQuestionModal;