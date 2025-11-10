import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { produce } from 'immer';
// FIX: Removed duplicate imports for MultipleChoiceQuestion, MultipleSelectQuestion, TrueFalseQuestion, and FillInBlankQuestion.
import { Subject, Question, Lesson, QuestionType, MultipleChoiceQuestion, MultipleSelectQuestion, TrueFalseQuestion, TrueFalseMultiQuestion, MatchingQuestion, FillInBlankQuestion, ReadingComprehensionQuestion, SubQuestion, Answer } from '../types';
import { PlusIcon, TrashIcon, SparklesIcon, UploadIcon, XIcon, CropIcon, PencilIcon, ArrowRightIcon, ChevronDownIcon, FileTextIcon } from './Icons';
import { GoogleGenAI, Type } from "@google/genai";
import MathRenderer from './MathRenderer';
import FormulaPaletteModal from './FormulaPaletteModal';
import MathInput from './MathInput';
import ImageCropModal from './ImageCropModal';
import SubQuestionModal, { getDefaultSubQuestion } from './SubQuestionModal';
import { generateQuestionTemplateDocx } from '../utils/docx-exporter';

interface AddQuestionsViewProps {
  subjects: Subject[];
  lessons: Lesson[];
  questions: Question[];
  addSubject: (name: string) => Subject | null;
  addLesson: (name: string, subjectId: string) => Lesson | null;
  addQuestion: (question: Omit<Question, 'id'>) => void;
  addBulkQuestions: (questions: Omit<Question, 'id'>[]) => void;
  updateQuestionLesson: (questionId: string, newLessonId: string) => void;
  deleteQuestion: (questionId: string) => void;
}

const DRAFT_KEY = 'quizmaster_add_question_draft';
const difficultyLevels: Array<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao'> = ['Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao'];
const questionTypesForAi: QuestionType[] = ['multiple_choice', 'multiple_select', 'true_false', 'fill_in_blank'];


const AiSuggestionModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (context: string, type: 'multiple_choice' | 'multiple_select' | 'true_false' | 'fill_in_blank', difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao') => void;
  isLoading: boolean;
}> = ({ isOpen, onClose, onSubmit, isLoading }) => {
  const [context, setContext] = useState('');
  const [type, setType] = useState<'multiple_choice' | 'multiple_select' | 'true_false' | 'fill_in_blank'>('multiple_choice');
  const [difficulty, setDifficulty] = useState<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao'>('Thông hiểu');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 p-6 rounded-lg w-full max-w-xl space-y-4">
        <h3 className="font-bold text-lg">Gợi ý câu hỏi bằng AI</h3>
        <textarea
          value={context}
          onChange={(e) => setContext(e.target.value)}
          rows={8}
          placeholder="Dán một đoạn văn bản, một định nghĩa, hoặc một vài từ khóa liên quan đến câu hỏi bạn muốn tạo..."
          className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-sm"
        />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
                <label className="block text-xs font-medium text-gray-400 mb-1">Loại câu hỏi mong muốn</label>
                <select value={type} onChange={(e) => setType(e.target.value as any)} className="w-full bg-gray-700 p-2 rounded">
                    <option value="multiple_choice">Trắc nghiệm (1 đáp án)</option>
                    <option value="multiple_select">Trắc nghiệm (Nhiều đáp án)</option>
                    <option value="true_false">Đúng/Sai</option>
                    <option value="fill_in_blank">Điền vào chỗ trống</option>
                </select>
            </div>
             <div>
                <label className="block text-xs font-medium text-gray-400 mb-1">Mức độ khó</label>
                <select value={difficulty} onChange={(e) => setDifficulty(e.target.value as any)} className="w-full bg-gray-700 p-2 rounded">
                    {difficultyLevels.map(level => <option key={level} value={level}>{level}</option>)}
                </select>
            </div>
        </div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} disabled={isLoading} className="bg-gray-600 px-4 py-2 rounded-md disabled:opacity-50">Hủy</button>
          <button onClick={() => onSubmit(context, type, difficulty)} disabled={isLoading || !context.trim()} className="bg-indigo-600 px-4 py-2 rounded-md flex items-center gap-2 disabled:bg-gray-500 disabled:cursor-wait">
            {isLoading ? (
              <>
                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                Đang tạo...
              </>
            ) : (
              <>
                <SparklesIcon /> Tạo câu hỏi
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

const AddQuestionsView: React.FC<AddQuestionsViewProps> = ({ subjects, lessons, addSubject, addLesson, addQuestion, addBulkQuestions }) => {
  const [tab, setTab] = useState<'single' | 'bulk_ai' | 'bulk_manual' | 'file_ai'>('single');
  const [questionType, setQuestionType] = useState<QuestionType>('multiple_choice');

  // Common state
  const [questionText, setQuestionText] = useState('');
  const [explanation, setExplanation] = useState('');
  const [difficulty, setDifficulty] = useState<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao'>('Thông hiểu');
  const [points, setPoints] = useState<number>(1);
  const [selectedSubject, setSelectedSubject] = useState<string>('');
  const [selectedLesson, setSelectedLesson] = useState<string>('');
  const [originalImageUrl, setOriginalImageUrl] = useState<string | undefined>();
  const [finalImageUrl, setFinalImageUrl] = useState<string | undefined>();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Type-specific state
  const [mcAnswers, setMcAnswers] = useState<Answer[]>([{text:''}, {text:''}, {text:''}, {text:''}]);
  const [mcCorrectAnswerIndex, setMcCorrectAnswerIndex] = useState(0);

  const [msAnswers, setMsAnswers] = useState<Answer[]>([{text:''}, {text:''}, {text:''}, {text:''}]);
  const [msCorrectAnswerIndices, setMsCorrectAnswerIndices] = useState<number[]>([]);

  const [tfCorrectAnswer, setTfCorrectAnswer] = useState(true);

  const [tfmStatements, setTfmStatements] = useState<string[]>(['']);
  const [tfmCorrectAnswers, setTfmCorrectAnswers] = useState<boolean[]>([true]);

  const [matchingPrompts, setMatchingPrompts] = useState<string[]>(['']);
  const [matchingAnswers, setMatchingAnswers] = useState<string[]>(['']);

  const [fibCorrectAnswers, setFibCorrectAnswers] = useState<string[]>(['']);
  
  const [readingSubQuestions, setReadingSubQuestions] = useState<SubQuestion[]>([]);
  const [editingSubQuestionIndex, setEditingSubQuestionIndex] = useState<number | null>(null);


  // Modal states
  const [isAddSubjectModalOpen, setIsAddSubjectModalOpen] = useState(false);
  const [isAddLessonModalOpen, setIsAddLessonModalOpen] = useState(false);
  const [newSubjectName, setNewSubjectName] = useState('');
  const [newLessonName, setNewLessonName] = useState('');
  const [isAiSuggestionModalOpen, setIsAiSuggestionModalOpen] = useState(false);
  const [isGeneratingSuggestion, setIsGeneratingSuggestion] = useState(false);
  const [isCropModalOpen, setIsCropModalOpen] = useState(false);
  const [isSubQuestionModalOpen, setIsSubQuestionModalOpen] = useState(false);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [isUrlLoading, setIsUrlLoading] = useState(false);

  // AI Bulk state
  const [aiInputMode, setAiInputMode] = useState<'text' | 'image'>('text');
  const [aiBulkText, setAiBulkText] = useState('');
  const [aiBulkImage, setAiBulkImage] = useState<string | null>(null);
  const [aiBulkSubject, setAiBulkSubject] = useState<string>('');
  const [aiBulkLesson, setAiBulkLesson] = useState<string>('');
  const [aiBulkDifficultyMatrix, setAiBulkDifficultyMatrix] = useState<Partial<Record<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao', number>>>({});
  const [isGeneratingAi, setIsGeneratingAi] = useState(false);
  const [generatedAiQuestions, setGeneratedAiQuestions] = useState<Omit<Question, 'id'>[]>([]);
  const [isAiBulkUploadModalOpen, setIsAiBulkUploadModalOpen] = useState(false);
  const [aiBulkImageUrlInput, setAiBulkImageUrlInput] = useState('');
  const [isAiBulkUrlLoading, setIsAiBulkUrlLoading] = useState(false);
  const aiBulkFileInputRef = useRef<HTMLInputElement>(null);

  // Manual Bulk state
  const [manualBulkText, setManualBulkText] = useState('');
  const [manualBulkSubject, setManualBulkSubject] = useState<string>('');
  const [manualBulkLesson, setManualBulkLesson] = useState<string>('');
  const [parsedQuestions, setParsedQuestions] = useState<{questions: Omit<Question, 'id'>[], errors: string[]}>({ questions: [], errors: [] });
  const [isParsingManual, setIsParsingManual] = useState(false);

  // File AI state
    const [fileAiSubject, setFileAiSubject] = useState<string>('');
    const [fileAiLesson, setFileAiLesson] = useState<string>('');
    const [uploadedFile, setUploadedFile] = useState<File | null>(null);
    const [isParsingFile, setIsParsingFile] = useState(false);
    const [parsedFileQuestions, setParsedFileQuestions] = useState<Omit<Question, 'id'>[]>([]);
    const [fileParseError, setFileParseError] = useState<string>('');
    const fileAiInputRef = useRef<HTMLInputElement>(null);
  
  const [filteredLessons, setFilteredLessons] = useState<Lesson[]>([]);

  // Formula Editor Modal State
  const [isFormulaModalOpen, setIsFormulaModalOpen] = useState(false);
  const [formulaTarget, setFormulaTarget] = useState<{ ref: React.RefObject<HTMLTextAreaElement>, setter: (value: string | ((prev: string) => string)) => void } | null>(null);

  // Refs for textareas to manage cursor position
  const questionTextRef = useRef<HTMLTextAreaElement>(null);
  const explanationRef = useRef<HTMLTextAreaElement>(null);

  const manualBulkPlaceholder = `Ví dụ định dạng (Dán nội dung của bạn đè lên đây):

[QUESTION]
Trái Đất là hành tinh thứ mấy trong Hệ Mặt Trời?
[TYPE] multiple_choice
[ANSWERS]
Thứ hai
Thứ ba*
Thứ tư
[EXPLANATION]
Trái Đất là hành tinh thứ ba tính từ Mặt Trời.
[POINTS] 0.5
[DIFFICULTY] Nhận biết
---
[QUESTION]
Chọn các thành phố là thủ đô quốc gia.
[TYPE] multiple_select
[ANSWERS]
Hà Nội*
New York
Paris*
TP. Hồ Chí Minh
[DIFFICULTY] Thông hiểu
---
[QUESTION]
Nước sôi ở 100 độ C trong điều kiện áp suất tiêu chuẩn.
[TYPE] true_false
[ANSWERS]
Đúng*
---
[QUESTION]
Paris là thủ đô của nước [____].
[TYPE] fill_in_blank
[ANSWERS]
Pháp; France
`;

  // Auto-update total points for Reading Comprehension
  useEffect(() => {
    if (questionType === 'reading_comprehension') {
        const totalPoints = readingSubQuestions.reduce((sum, sq) => sum + (sq.points || 0), 0);
        setPoints(totalPoints);
    }
  }, [readingSubQuestions, questionType]);
  
  const restoreDraft = useCallback(() => {
    const savedDraft = localStorage.getItem(DRAFT_KEY);
    if (savedDraft) {
      try {
        const draft = JSON.parse(savedDraft);
        const isPristine = !draft.questionText && !draft.explanation && !draft.finalImageUrl && (!draft.mcAnswers || draft.mcAnswers.every((a: Answer) => !a.text));
        
        if (!isPristine && window.confirm('Tìm thấy một bản nháp câu hỏi chưa hoàn thành. Bạn có muốn khôi phục không? (Chọn "Cancel" sẽ xóa bản nháp)')) {
            setQuestionType(draft.questionType || 'multiple_choice');
            setQuestionText(draft.questionText || '');
            setExplanation(draft.explanation || '');
            setDifficulty(draft.difficulty || 'Thông hiểu');
            setPoints(draft.points || 1);
            setSelectedSubject(draft.selectedSubject || '');
            setSelectedLesson(draft.selectedLesson || '');
            setFinalImageUrl(draft.finalImageUrl || undefined);
            setOriginalImageUrl(draft.finalImageUrl || undefined); 
            setMcAnswers(draft.mcAnswers && draft.mcAnswers.length > 0 ? draft.mcAnswers : [{text:''}, {text:''}, {text:''}, {text:''}]);
            setMcCorrectAnswerIndex(draft.mcCorrectAnswerIndex || 0);
            setMsAnswers(draft.msAnswers && draft.msAnswers.length > 0 ? draft.msAnswers : [{text:''}, {text:''}, {text:''}, {text:''}]);
            setMsCorrectAnswerIndices(draft.msCorrectAnswerIndices || []);
            setTfCorrectAnswer(draft.tfCorrectAnswer === true);
            setTfmStatements(draft.tfmStatements && draft.tfmStatements.length > 0 ? draft.tfmStatements : ['']);
            setTfmCorrectAnswers(draft.tfmCorrectAnswers && draft.tfmCorrectAnswers.length > 0 ? draft.tfmCorrectAnswers : [true]);
            setMatchingPrompts(draft.matchingPrompts && draft.matchingPrompts.length > 0 ? draft.matchingPrompts : ['']);
            setMatchingAnswers(draft.matchingAnswers && draft.matchingAnswers.length > 0 ? draft.matchingAnswers : ['']);
            setFibCorrectAnswers(draft.fibCorrectAnswers && draft.fibCorrectAnswers.length > 0 ? draft.fibCorrectAnswers : ['']);
            setReadingSubQuestions(draft.readingSubQuestions || []);
        } else if (!isPristine) {
            localStorage.removeItem(DRAFT_KEY);
        }
      } catch (e) {
        console.error("Failed to parse question draft", e);
        localStorage.removeItem(DRAFT_KEY);
      }
    }
  }, []);

  useEffect(() => {
    restoreDraft();
  }, [restoreDraft]);

  // Autosave draft
  useEffect(() => {
    if (tab !== 'single') return;

    const draftData = {
        questionType, questionText, explanation, difficulty, points, selectedSubject,
        selectedLesson, finalImageUrl, mcAnswers, mcCorrectAnswerIndex, msAnswers,
        msCorrectAnswerIndices, tfCorrectAnswer, tfmStatements, tfmCorrectAnswers,
        matchingPrompts, matchingAnswers, fibCorrectAnswers, readingSubQuestions,
    };
    
    const isPristine = !questionText && !explanation && !finalImageUrl && 
                       (mcAnswers?.every(a => !a.text) ?? true) && 
                       (msAnswers?.every(a => !a.text) ?? true) && 
                       (tfmStatements?.every(a => !a) ?? true) && 
                       (matchingPrompts?.every(a => !a) ?? true) && 
                       (matchingAnswers?.every(a => !a) ?? true) && 
                       (fibCorrectAnswers?.every(a => !a) ?? true) && 
                       readingSubQuestions.length === 0;

    if (!isPristine) {
      const handler = setTimeout(() => {
        localStorage.setItem(DRAFT_KEY, JSON.stringify(draftData));
      }, 1000);
      return () => clearTimeout(handler);
    } else {
        localStorage.removeItem(DRAFT_KEY);
    }
  }, [
    tab, questionType, questionText, explanation, difficulty, points, selectedSubject,
    selectedLesson, finalImageUrl, mcAnswers, mcCorrectAnswerIndex, msAnswers,
    msCorrectAnswerIndices, tfCorrectAnswer, tfmStatements, tfmCorrectAnswers,
    matchingPrompts, matchingAnswers, fibCorrectAnswers, readingSubQuestions,
  ]);
  
  const openFormulaModal = (setter: (value: string | ((prev: string) => string)) => void, ref: React.RefObject<HTMLTextAreaElement>) => {
    setFormulaTarget({ setter, ref });
    setIsFormulaModalOpen(true);
  };
  
  const handleInsertFormula = (code: string) => {
    if (formulaTarget && formulaTarget.ref.current) {
        const textarea = formulaTarget.ref.current;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        formulaTarget.setter(prev => `${prev.substring(0, start)}${code}${prev.substring(end)}`);
        
        textarea.focus();
        setTimeout(() => { textarea.selectionStart = textarea.selectionEnd = start + code.length; }, 0);
    }
    setIsFormulaModalOpen(false);
  };
  
  const activeSubjectId = useMemo(() => {
      switch (tab) {
        case 'single': return selectedSubject;
        case 'bulk_ai': return aiBulkSubject;
        case 'bulk_manual': return manualBulkSubject;
        case 'file_ai': return fileAiSubject;
        default: return '';
      }
  }, [tab, selectedSubject, aiBulkSubject, manualBulkSubject, fileAiSubject]);

  useEffect(() => {
    if (activeSubjectId) {
      setFilteredLessons(lessons.filter(l => l.subjectId === activeSubjectId));
    } else {
      setFilteredLessons([]);
    }
    // Reset lesson selection when subject changes
    if (tab === 'single') setSelectedLesson('');
    else if (tab === 'bulk_ai') setAiBulkLesson('');
    else if (tab === 'bulk_manual') setManualBulkLesson('');
    else if (tab === 'file_ai') setFileAiLesson('');
  }, [activeSubjectId, lessons, tab]);
  
  const handleAddSubject = () => {
    const newSub = addSubject(newSubjectName);
    if (newSub) {
      if(tab === 'single') setSelectedSubject(newSub.id);
      else if (tab === 'bulk_ai') setAiBulkSubject(newSub.id);
      else if (tab === 'bulk_manual') setManualBulkSubject(newSub.id);
      else if (tab === 'file_ai') setFileAiSubject(newSub.id);

      setNewSubjectName('');
      setIsAddSubjectModalOpen(false);
    } else {
      alert('Tên môn học không hợp lệ hoặc đã tồn tại.');
    }
  };
  
  const handleAddLesson = () => {
    if(!activeSubjectId) {
      alert('Vui lòng chọn môn học trước khi thêm bài.');
      return;
    }
    const newLes = addLesson(newLessonName, activeSubjectId);
    if(newLes) {
        if(tab === 'single') setSelectedLesson(newLes.id);
        else if (tab === 'bulk_ai') setAiBulkLesson(newLes.id);
        else if (tab === 'bulk_manual') setManualBulkLesson(newLes.id);
        else if (tab === 'file_ai') setFileAiLesson(newLes.id);
        setNewLessonName('');
        setIsAddLessonModalOpen(false);
    } else {
        alert('Tên bài học không hợp lệ hoặc đã tồn tại trong môn này.');
    }
  }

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
      // NOTE: A CORS proxy would be more reliable, but for this environment,
      // a direct fetch is the only option. We'll handle errors gracefully.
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
  
  const resetForm = () => {
      setQuestionType('multiple_choice'); setQuestionText(''); setExplanation('');
      setDifficulty('Thông hiểu'); setPoints(1); handleRemoveImage();
      setMcAnswers([{ text: '' }, { text: '' }, { text: '' }, { text: '' }]); setMcCorrectAnswerIndex(0);
      setMsAnswers([{ text: '' }, { text: '' }, { text: '' }, { text: '' }]); setMsCorrectAnswerIndices([]);
      setTfCorrectAnswer(true); setTfmStatements(['']); setTfmCorrectAnswers([true]);
      setMatchingPrompts(['']); setMatchingAnswers(['']); setFibCorrectAnswers(['']);
      setReadingSubQuestions([]);
      if(fileInputRef.current) fileInputRef.current.value = "";
      localStorage.removeItem(DRAFT_KEY);
  };
  
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedLesson) { alert('Vui lòng chọn môn học và bài học.'); return; }
    
    let questionData: Omit<Question, 'id'> | null = null;
    
    try {
        switch (questionType) {
            case 'multiple_choice': {
                if (mcAnswers.some(a => !a.text.trim())) throw new Error("Vui lòng điền tất cả các đáp án trắc nghiệm.");
                const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                const mcQuestion: Omit<MultipleChoiceQuestion, 'id'> = { ...baseData, type: 'multiple_choice', answers: mcAnswers, correctAnswerIndex: mcCorrectAnswerIndex };
                questionData = mcQuestion;
                break;
            }
            case 'multiple_select': {
                if (msAnswers.some(a => !a.text.trim())) throw new Error("Vui lòng điền tất cả các đáp án.");
                if (msCorrectAnswerIndices.length === 0) throw new Error("Vui lòng chọn ít nhất một đáp án đúng.");
                const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                const msQuestion: Omit<MultipleSelectQuestion, 'id'> = { ...baseData, type: 'multiple_select', answers: msAnswers, correctAnswerIndices: msCorrectAnswerIndices };
                questionData = msQuestion;
                break;
            }
            case 'true_false': {
                 const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                 const tfQuestion: Omit<TrueFalseQuestion, 'id'> = { ...baseData, type: 'true_false', correctAnswer: tfCorrectAnswer };
                 questionData = tfQuestion;
                 break;
            }
            case 'true_false_multi': {
                if (tfmStatements.some(s => !s.trim())) throw new Error("Vui lòng điền tất cả các mệnh đề.");
                 const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                const tfmQuestion: Omit<TrueFalseMultiQuestion, 'id'> = { ...baseData, type: 'true_false_multi', statements: tfmStatements, correctAnswers: tfmCorrectAnswers };
                questionData = tfmQuestion;
                break;
            }
            case 'matching': {
                if (matchingPrompts.some(p => !p.trim()) || matchingAnswers.some(a => !a.trim()) || matchingPrompts.length !== matchingAnswers.length) throw new Error("Cột A và Cột B phải có cùng số lượng mục và không được để trống.");
                const correctPairs = matchingPrompts.map((prompt, i) => ({ prompt, answer: matchingAnswers[i] }));
                 const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                const matchQuestion: Omit<MatchingQuestion, 'id'> = { ...baseData, type: 'matching', prompts: [...matchingPrompts], answers: [...matchingAnswers], correctPairs };
                questionData = matchQuestion;
                break;
            }
            case 'fill_in_blank': {
                 const answers = fibCorrectAnswers.map(ans => ans.split(';').map(a => a.trim())).filter(arr => arr.length > 0 && arr[0] !== '');
                 if (answers.length === 0) throw new Error("Vui lòng cung cấp ít nhất một đáp án đúng cho ô trống.");
                const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                const fibQuestion: Omit<FillInBlankQuestion, 'id'> = { ...baseData, type: 'fill_in_blank', correctAnswers: answers };
                questionData = fibQuestion;
                break;
            }
            case 'reading_comprehension': {
                if (readingSubQuestions.length === 0) throw new Error("Vui lòng thêm ít nhất một câu hỏi con cho bài đọc hiểu.");
                // Points are already calculated and stored in the `points` state via useEffect
                const baseData = { lessonId: selectedLesson, questionText, imageUrl: finalImageUrl, explanation, difficulty, points };
                const rcQuestion: Omit<ReadingComprehensionQuestion, 'id'> = { ...baseData, type: 'reading_comprehension', subQuestions: readingSubQuestions };
                questionData = rcQuestion;
                break;
            }
        }

        if (questionData) {
            addQuestion(questionData);
            alert('Thêm câu hỏi thành công!');
            resetForm();
        }
    } catch (error) {
        alert(`Đã xảy ra lỗi: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
    }
  };
  
  const getAiBulkSchema = () => ({
    type: Type.OBJECT,
    properties: {
        questions: {
            type: Type.ARRAY,
            items: {
                type: Type.OBJECT,
                properties: {
                    questionText: { type: Type.STRING, description: "Nội dung câu hỏi. Với 'fill_in_blank', phải chứa '[____]'." },
                    explanation: { type: Type.STRING, description: "Lời giải thích chi tiết." },
                    difficulty: { type: Type.STRING, enum: difficultyLevels },
                    points: { type: Type.NUMBER, description: "Điểm cho câu hỏi. Mặc định là 1." },
                    type: { type: Type.STRING, enum: questionTypesForAi },
                    answers: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Dùng cho 'multiple_choice' và 'multiple_select'. Phải có 4 đáp án." },
                    correctAnswerIndex: { type: Type.INTEGER, description: "Dùng cho 'multiple_choice'." },
                    correctAnswerIndices: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: "Dùng cho 'multiple_select'." },
                    correctAnswer: { type: Type.BOOLEAN, description: "Dùng cho 'true_false'." },
                    correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Dùng cho 'fill_in_blank', chứa các đáp án đúng có thể." },
                },
                required: ['questionText', 'explanation', 'difficulty', 'type']
            }
        }
    }
  });

  const handleAiBulkImageSelected = (file: File | Blob | null) => {
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        alert('Tệp không phải là hình ảnh hợp lệ.');
        return;
    }
    if (file.size > 4 * 1024 * 1024) { // 4MB limit for Gemini
        alert('Kích thước ảnh không được vượt quá 4MB.');
        return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
        setAiBulkImage(reader.result as string);
        setAiInputMode('image');
        setIsAiBulkUploadModalOpen(false);
        setAiBulkImageUrlInput('');
    };
    reader.readAsDataURL(file);
  };
  
  const handleAiBulkUrlUpload = async () => {
    if (!aiBulkImageUrlInput.trim()) {
      alert('Vui lòng nhập URL hình ảnh.');
      return;
    }
    setIsAiBulkUrlLoading(true);
    try {
      const response = await fetch(aiBulkImageUrlInput);
      if (!response.ok) {
        throw new Error(`Không thể tải ảnh. Mã lỗi: ${response.status}`);
      }
      const blob = await response.blob();
      handleAiBulkImageSelected(blob);
    } catch (error) {
      console.error('Lỗi khi tải ảnh từ URL:', error);
      alert(`Không thể tải ảnh từ URL. Link có thể không hợp lệ hoặc bị chặn bởi chính sách CORS. Vui lòng thử tải ảnh về máy và upload thủ công.`);
    } finally {
      setIsAiBulkUrlLoading(false);
    }
  };

  const handleAiBulkPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    const items = event.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const file = items[i].getAsFile();
        if (file) {
          event.preventDefault();
          handleAiBulkImageSelected(file);
          return;
        }
      }
    }
  };

  const handleGenerateBulkFromAi = async () => {
    if (!aiBulkLesson) { alert("Vui lòng chọn bài học."); return; }
    
    const difficultyRequests = Object.entries(aiBulkDifficultyMatrix)
        .filter(([, count]) => typeof count === 'number' && count > 0)
        .map(([difficulty, count]) => `${count} câu mức độ "${difficulty}"`)
        .join(', ');

    if (!difficultyRequests) {
        alert("Vui lòng nhập số lượng câu hỏi cần tạo.");
        return;
    }
      
    setIsGeneratingAi(true);
    setGeneratedAiQuestions([]);
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const lessonName = lessons.find(l => l.id === aiBulkLesson)?.name || '';
        
        let prompt = '';
        const parts: any[] = [];
        const questionTypesString = "trắc nghiệm một đáp án (multiple_choice), nhiều đáp án (multiple_select), đúng/sai (true_false), và điền vào chỗ trống (fill_in_blank)";

        if (aiInputMode === 'image' && aiBulkImage) {
            const [header, base64Data] = aiBulkImage.split(',');
            const mimeType = header.split(':')[1].split(';')[0];
            
            parts.push({ 
                inlineData: { mimeType, data: base64Data } 
            });

            const userPrompt = aiBulkText.trim() || 'tạo câu hỏi về hình ảnh này';
            prompt = `Dựa vào hình ảnh và yêu cầu sau đây: "${userPrompt}", liên quan đến bài học "${lessonName}", hãy tạo ra các câu hỏi với các loại ngẫu nhiên trong số: ${questionTypesString}. Tổng số lượng và mức độ khó như sau: ${difficultyRequests}. Mỗi câu hỏi trắc nghiệm phải có 4 đáp án. Cung cấp kết quả dưới dạng JSON theo schema đã cho.`;
            parts.push({ text: prompt });
            
        } else {
             if (!aiBulkText.trim()) { alert("Vui lòng nhập nội dung để AI tạo câu hỏi."); setIsGeneratingAi(false); return; }
             prompt = `Dựa vào nội dung sau đây về bài học "${lessonName}":\n\n---\n${aiBulkText}\n---\n\nHãy tạo ra các câu hỏi với các loại ngẫu nhiên trong số: ${questionTypesString}. Tổng số lượng và mức độ khó như sau: ${difficultyRequests}. Mỗi câu hỏi trắc nghiệm phải có 4 đáp án. Cung cấp kết quả dưới dạng JSON theo schema đã cho.`;
             parts.push({ text: prompt });
        }
        
        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts },
            config: {
                responseMimeType: 'application/json',
                responseSchema: getAiBulkSchema()
            }
        });
        
        const result = JSON.parse(response.text.trim());
        if (result.questions && Array.isArray(result.questions)) {
            const formattedQuestions = result.questions.map((q: any) => {
                const baseQuestion: any = {
                    lessonId: aiBulkLesson,
                    questionText: q.questionText,
                    explanation: q.explanation || '',
                    difficulty: q.difficulty,
                    points: q.points || 1,
                    type: q.type,
                };
    
                switch (q.type) {
                    case 'multiple_choice':
                        return { ...baseQuestion, answers: (q.answers || []).map((text: string) => ({ text })), correctAnswerIndex: q.correctAnswerIndex ?? 0 };
                    case 'multiple_select':
                        return { ...baseQuestion, answers: (q.answers || []).map((text: string) => ({ text })), correctAnswerIndices: q.correctAnswerIndices || [] };
                    case 'true_false':
                        return { ...baseQuestion, correctAnswer: q.correctAnswer === true };
                    case 'fill_in_blank':
                        return { ...baseQuestion, correctAnswers: [q.correctAnswers || ['']] };
                    default: return null;
                }
            }).filter(Boolean);
            setGeneratedAiQuestions(formattedQuestions as Omit<Question, 'id'>[]);
        } else {
            throw new Error("AI không trả về dữ liệu câu hỏi hợp lệ.");
        }
    } catch (error) {
        console.error("Lỗi tạo câu hỏi bằng AI:", error);
        alert(`Đã có lỗi xảy ra: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
    } finally {
        setIsGeneratingAi(false);
    }
  };

  const handleSaveGeneratedAi = () => {
      if(generatedAiQuestions.length > 0){
          addBulkQuestions(generatedAiQuestions);
          alert(`Đã thêm thành công ${generatedAiQuestions.length} câu hỏi.`);
          setGeneratedAiQuestions([]);
          setAiBulkText('');
          setAiBulkImage(null);
          setAiInputMode('text');
          setAiBulkDifficultyMatrix({});
      }
  };

  const handleParseManualBulk = async () => {
    if (!manualBulkLesson) { alert("Vui lòng chọn bài học."); return; }
    setIsParsingManual(true);
    setParsedQuestions({ questions: [], errors: [] });
    // Use a timeout to allow the UI to update to the loading state
    await new Promise(resolve => setTimeout(resolve, 50));

    const questions: Omit<Question, 'id'>[] = [];
    const errors: string[] = [];
    const questionBlocks = manualBulkText.split(/\n---\n/);

    questionBlocks.forEach((block, index) => {
        const trimmedBlock = block.trim();
        if (!trimmedBlock) return;

        try {
            const parts = trimmedBlock.split(/\[([A-Z_]+)\]/).slice(1);
            const data: Record<string, string> = {};
            for (let i = 0; i < parts.length; i += 2) {
                data[parts[i]] = parts[i + 1].trim();
            }

            const questionText = data.QUESTION;
            if (!questionText) throw new Error("Thiếu thẻ [QUESTION].");

            const type = data.TYPE as QuestionType;
            if (!type) throw new Error("Thiếu thẻ [TYPE].");

            const answersText = data.ANSWERS;
            if (!answersText) throw new Error("Thiếu thẻ [ANSWERS].");

            const explanation = data.EXPLANATION || '';
            const points = data.POINTS ? parseFloat(data.POINTS) : 1;
            if (isNaN(points)) throw new Error("Giá trị [POINTS] không hợp lệ.");
            
            const difficulty = (data.DIFFICULTY as Question['difficulty']) || 'Thông hiểu';
            if (!difficultyLevels.includes(difficulty)) throw new Error(`Giá trị [DIFFICULTY] không hợp lệ: ${difficulty}.`);

            let questionObject: Omit<Question, 'id'>;

            const baseData = { lessonId: manualBulkLesson, questionText, explanation, difficulty, points, imageUrl: undefined };
            
            switch (type) {
                case 'multiple_choice': {
                    const answers = answersText.split('\n').map(a => a.trim()).filter(Boolean);
                    const correctAnswerIndex = answers.findIndex(a => a.endsWith('*'));
                    if (correctAnswerIndex === -1) throw new Error("Phải có một đáp án đúng được đánh dấu *.");
                    const finalAnswers = answers.map(a => ({ text: a.replace(/\*$/, '').trim() }));
                    const mcQuestion: Omit<MultipleChoiceQuestion, 'id'> = { ...baseData, type, answers: finalAnswers, correctAnswerIndex };
                    questionObject = mcQuestion;
                    break;
                }
                case 'multiple_select': {
                    const answers = answersText.split('\n').map(a => a.trim()).filter(Boolean);
                    const correctAnswerIndices = answers.map((a, i) => a.endsWith('*') ? i : -1).filter(i => i !== -1);
                    if (correctAnswerIndices.length === 0) throw new Error("Phải có ít nhất một đáp án đúng được đánh dấu *.");
                    const finalAnswers = answers.map(a => ({ text: a.replace(/\*$/, '').trim() }));
                    const msQuestion: Omit<MultipleSelectQuestion, 'id'> = { ...baseData, type, answers: finalAnswers, correctAnswerIndices };
                    questionObject = msQuestion;
                    break;
                }
                case 'true_false': {
                    const correctAnswer = answersText.toLowerCase().includes('đúng');
                    const tfQuestion: Omit<TrueFalseQuestion, 'id'> = { ...baseData, type, correctAnswer };
                    questionObject = tfQuestion;
                    break;
                }
                case 'fill_in_blank': {
                     const correctAnswers = [answersText.split(';').map(s => s.trim())];
                     const fibQuestion: Omit<FillInBlankQuestion, 'id'> = { ...baseData, type, correctAnswers };
                     questionObject = fibQuestion;
                     break;
                }
                default:
                    throw new Error(`Loại câu hỏi không được hỗ trợ: ${type}. Chỉ hỗ trợ: multiple_choice, multiple_select, true_false, fill_in_blank.`);
            }
            questions.push(questionObject);
        } catch (e) {
            errors.push(`Lỗi ở câu hỏi #${index + 1}: ${e instanceof Error ? e.message : String(e)}`);
        }
    });
    setParsedQuestions({ questions, errors });
    setIsParsingManual(false);
  };
  
  const handleSaveManualBulk = () => {
    if(parsedQuestions.questions.length > 0) {
        addBulkQuestions(parsedQuestions.questions);
        alert(`Đã thêm thành công ${parsedQuestions.questions.length} câu hỏi.`);
        setParsedQuestions({ questions: [], errors: [] });
        setManualBulkText('');
    }
  };

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      setUploadedFile(file);
      setParsedFileQuestions([]);
      setFileParseError('');
    }
  };

  const handleParseFileWithAi = async () => {
    if (!uploadedFile) { alert("Vui lòng chọn một tệp để tải lên."); return; }
    if (!fileAiLesson) { alert("Vui lòng chọn bài học để lưu các câu hỏi được tạo."); return; }

    setIsParsingFile(true);
    setParsedFileQuestions([]);
    setFileParseError('');

    if (uploadedFile.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' || uploadedFile.name.toLowerCase().endsWith('.docx')) {
        setFileParseError('Tệp Word (.docx) không được hỗ trợ trực tiếp. Vui lòng mở tệp của bạn, chọn "Lưu thành" (Save As) và chọn định dạng PDF, sau đó tải lên tệp PDF đó.');
        setIsParsingFile(false);
        if (fileAiInputRef.current) fileAiInputRef.current.value = "";
        setUploadedFile(null);
        return;
    }

    try {
        const reader = new FileReader();
        reader.readAsDataURL(uploadedFile);
        reader.onloadend = async () => {
            try {
                const base64DataUrl = reader.result as string;
                const [header, base64Data] = base64DataUrl.split(',');
                const mimeType = header.split(':')[1].split(';')[0];
                
                const supportedMimeTypes = [
                    'application/pdf',
                    'text/plain',
                    'text/markdown',
                ];
                
                if (!supportedMimeTypes.includes(mimeType)) {
                    throw new Error(`Loại tệp không được hỗ trợ: ${uploadedFile.name}. Vui lòng chỉ tải lên tệp PDF, TXT, hoặc Markdown.`);
                }
    
                const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
                const prompt = `Bạn là một trợ lý chuyên nghiệp có nhiệm vụ phân tích một tệp tài liệu (PDF, TXT, ...) và chuyển đổi nội dung của nó thành một cấu trúc câu hỏi JSON. Tệp được cung cấp tuân theo một định dạng có cấu trúc sử dụng các tiêu đề đặc biệt và bảng. Nhiệm vụ của bạn là đọc các bảng này và tạo câu hỏi một cách chính xác.

**QUY TẮC PHÂN TÍCH:**
1.  **Xác định loại câu hỏi:** Mỗi phần câu hỏi được xác định bằng một từ khóa ngay phía trên bảng:
    *   \`[TYPE: MC]\` cho Trắc nghiệm một đáp án (Multiple Choice).
    *   \`[TYPE: MS]\` cho Trắc nghiệm nhiều đáp án (Multiple Select).
    *   \`[TYPE: TF]\` cho Đúng/Sai (True/False).
    *   \`[TYPE: FIB]\` cho Điền vào chỗ trống (Fill in the Blank).
2.  **Đọc dữ liệu từ bảng:** Trích xuất thông tin từ các cột tương ứng cho mỗi loại câu hỏi.
3.  **Tạo JSON:** Chuyển đổi dữ liệu đã trích xuất thành một mảng các đối tượng câu hỏi JSON theo schema được cung cấp.

**CẤU TRÚC BẢNG (QUAN TRỌNG):**
*   **Cho \`[TYPE: MC]\`:**
    *   Các cột: "Nội dung câu hỏi", "Đáp án A", "Đáp án B", "Đáp án C", "Đáp án D", "Đáp án đúng (A/B/C/D)", "Lời giải", "Mức độ", "Điểm".
    *   Gộp 4 cột đáp án vào mảng \`answers\`.
    *   Chuyển đổi cột "Đáp án đúng" (chữ cái A/B/C/D) thành chỉ số (index) bắt đầu từ 0 cho trường \`correctAnswerIndex\` (A=0, B=1,...).
*   **Cho \`[TYPE: MS]\`:**
    *   Cột tương tự như MC, nhưng cột "Đáp án đúng" chứa nhiều chữ cái, được phân cách bằng dấu phẩy (VD: "A,C").
    *   Chuyển đổi thành mảng chỉ số cho trường \`correctAnswerIndices\` (VD: "A,C" -> [0, 2]).
*   **Cho \`[TYPE: TF]\`:**
    *   Các cột: "Nội dung câu hỏi", "Đáp án đúng (Đúng/Sai)", "Lời giải", "Mức độ", "Điểm".
    *   Chuyển đổi cột "Đáp án đúng" thành giá trị boolean cho trường \`correctAnswer\` (Đúng=true, Sai=false).
*   **Cho \`[TYPE: FIB]\`:**
    *   Các cột: "Nội dung câu hỏi" (phải chứa \`[____]\`), "Đáp án đúng (phân cách bởi ';')", "Lời giải", "Mức độ", "Điểm".
    *   Nội dung trong cột "Đáp án đúng" sẽ là một chuỗi duy nhất trong mảng \`correctAnswers\`.

**YÊU CẦU QUAN TRỌNG:**
*   Bỏ qua bất kỳ văn bản nào bên ngoài các bảng được định dạng này.
*   Nếu một hàng trong bảng bị thiếu dữ liệu quan trọng, hãy bỏ qua hàng đó.
*   Chuyển đổi chính xác các giá trị "Mức độ" và "Điểm" (nếu không có, mặc định là 'Thông hiểu' và 1).
*   Đảm bảo đầu ra JSON tuân thủ nghiêm ngặt schema đã cho.

Dựa vào các quy tắc trên, hãy phân tích tệp đính kèm và tạo ra các câu hỏi.`;
    
                const filePart = { inlineData: { mimeType, data: base64Data } };
                const textPart = { text: prompt };
    
                const response = await ai.models.generateContent({
                    model: 'gemini-2.5-flash',
                    contents: { parts: [filePart, textPart] },
                    config: {
                        responseMimeType: 'application/json',
                        responseSchema: getAiBulkSchema()
                    }
                });
    
                const result = JSON.parse(response.text.trim());
                if (result.questions && Array.isArray(result.questions)) {
                    const formattedQuestions = result.questions.map((q: any) => {
                        const baseQuestion: any = {
                            lessonId: fileAiLesson,
                            questionText: q.questionText,
                            explanation: q.explanation || '',
                            difficulty: q.difficulty || 'Thông hiểu',
                            points: q.points || 1,
                            type: q.type,
                        };
            
                        switch (q.type) {
                            case 'multiple_choice':
                                return { ...baseQuestion, answers: (q.answers || []).map((text: string) => ({ text })), correctAnswerIndex: q.correctAnswerIndex ?? 0 };
                            case 'multiple_select':
                                return { ...baseQuestion, answers: (q.answers || []).map((text: string) => ({ text })), correctAnswerIndices: q.correctAnswerIndices || [] };
                            case 'true_false':
                                return { ...baseQuestion, correctAnswer: q.correctAnswer === true };
                            case 'fill_in_blank':
                                return { ...baseQuestion, correctAnswers: [q.correctAnswers || ['']] };
                            default: return null;
                        }
                    }).filter(Boolean);
                    setParsedFileQuestions(formattedQuestions as Omit<Question, 'id'>[]);
                } else {
                    throw new Error("AI không trả về dữ liệu câu hỏi hợp lệ từ tệp.");
                }
            } catch (error) {
                 console.error("Lỗi khi phân tích tệp bằng AI:", error);
                const errorMessage = error instanceof Error ? error.message : 'Một lỗi không xác định đã xảy ra.';
                setFileParseError(errorMessage);
                alert(`Đã có lỗi xảy ra: ${errorMessage}`);
            } finally {
                setIsParsingFile(false);
            }
        };

        reader.onerror = (error) => {
            console.error("Lỗi khi đọc tệp:", error);
            const errorMessage = "Không thể đọc tệp đã chọn.";
            setFileParseError(errorMessage);
            alert(`Đã có lỗi xảy ra: ${errorMessage}`);
            setIsParsingFile(false);
        };

    } catch (error) {
        console.error("Lỗi khi khởi tạo FileReader:", error);
        const errorMessage = error instanceof Error ? error.message : 'Một lỗi không xác định đã xảy ra.';
        setFileParseError(errorMessage);
        alert(`Đã có lỗi xảy ra: ${errorMessage}`);
        setIsParsingFile(false);
    }
  };
  
  const handleSaveFileAiQuestions = () => {
      if (parsedFileQuestions.length > 0) {
          addBulkQuestions(parsedFileQuestions);
          alert(`Đã thêm thành công ${parsedFileQuestions.length} câu hỏi.`);
          setParsedFileQuestions([]);
          setUploadedFile(null);
          if (fileAiInputRef.current) fileAiInputRef.current.value = "";
      }
  };

  const handleDownloadTemplate = async () => {
    try {
        await generateQuestionTemplateDocx();
    } catch (error) {
        console.error("Failed to generate DOCX template:", error);
        alert("Không thể tạo tệp mẫu. Vui lòng thử lại.");
    }
  };


  const getSingleAiSchema = (type: 'multiple_choice' | 'multiple_select' | 'true_false' | 'fill_in_blank') => {
    const baseProperties = {
        questionText: { type: Type.STRING, description: "Nội dung của câu hỏi. Đối với 'Điền vào chỗ trống', phải chứa `[____]`." },
        explanation: { type: Type.STRING, description: "Lời giải thích chi tiết cho câu trả lời đúng." },
        difficulty: { type: Type.STRING, enum: difficultyLevels, description: "Mức độ khó của câu hỏi."}
    };
    switch (type) {
        case 'multiple_choice':
            return { type: Type.OBJECT, properties: { ...baseProperties, answers: { type: Type.ARRAY, items: { type: Type.STRING } }, correctAnswerIndex: { type: Type.INTEGER } }, required: ['questionText', 'explanation', 'difficulty', 'answers', 'correctAnswerIndex'] };
        case 'multiple_select':
            return { type: Type.OBJECT, properties: { ...baseProperties, answers: { type: Type.ARRAY, items: { type: Type.STRING } }, correctAnswerIndices: { type: Type.ARRAY, items: { type: Type.INTEGER } } }, required: ['questionText', 'explanation', 'difficulty', 'answers', 'correctAnswerIndices'] };
        case 'true_false':
            return { type: Type.OBJECT, properties: { ...baseProperties, correctAnswer: { type: Type.BOOLEAN } }, required: ['questionText', 'explanation', 'difficulty', 'correctAnswer'] };
        case 'fill_in_blank':
            return { type: Type.OBJECT, properties: { ...baseProperties, correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Một mảng chứa các đáp án đúng có thể có." } }, required: ['questionText', 'explanation', 'difficulty', 'correctAnswers'] };
    }
  };

  const handleGenerateSingleAiQuestion = async (context: string, type: 'multiple_choice' | 'multiple_select' | 'true_false' | 'fill_in_blank', difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao') => {
    setIsGeneratingSuggestion(true);
    try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const lessonName = lessons.find(l => l.id === selectedLesson)?.name || '';
        const subjectName = subjects.find(s => s.id === selectedSubject)?.name || '';
        const prompt = `Tạo MỘT câu hỏi duy nhất loại '${type}' ở mức độ khó '${difficulty}' dựa trên ngữ cảnh sau về môn học "${subjectName}", bài học "${lessonName}":\n\n---\n${context}\n---\n\nHãy đảm bảo câu hỏi và đáp án có chất lượng cao. Trả về kết quả dưới dạng JSON theo schema đã cho.`;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [{ text: prompt }] },
            config: {
                responseMimeType: 'application/json',
                responseSchema: getSingleAiSchema(type)
            }
        });

        const result = JSON.parse(response.text.trim());
        
        // Autofill form
        setQuestionType(type);
        setQuestionText(result.questionText || '');
        setExplanation(result.explanation || '');
        setDifficulty(result.difficulty || 'Thông hiểu');

        switch(type) {
            case 'multiple_choice':
                setMcAnswers((result.answers || []).map((text: string) => ({ text })));
                setMcCorrectAnswerIndex(result.correctAnswerIndex || 0);
                break;
            case 'multiple_select':
                setMsAnswers((result.answers || []).map((text: string) => ({ text })));
                setMsCorrectAnswerIndices(result.correctAnswerIndices || []);
                break;
            case 'true_false':
                setTfCorrectAnswer(result.correctAnswer === true);
                break;
            case 'fill_in_blank':
                setFibCorrectAnswers(result.correctAnswers || ['']);
                break;
        }
        setIsAiSuggestionModalOpen(false);

    } catch (error) {
        console.error("Lỗi tạo gợi ý AI:", error);
        alert(`Đã có lỗi xảy ra khi tạo gợi ý: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
    } finally {
        setIsGeneratingSuggestion(false);
    }
  };
  
  // Handlers for dynamic form fields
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
  
  const getDifficultyClass = (difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao') => {
    switch(difficulty) {
        case 'Nhận biết': return 'bg-green-600';
        case 'Thông hiểu': return 'bg-blue-600';
        case 'Vận dụng': return 'bg-yellow-600';
        case 'Vận dụng cao': return 'bg-red-600';
        default: return 'bg-gray-600';
    }
  }

  const renderQuestionTypeSpecificFields = () => {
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

  return (
    <div className="space-y-6">
        <div className="bg-gray-800 p-6 rounded-lg shadow-xl">
            <div className="mb-6 border-b border-gray-700">
                <nav className="-mb-px flex space-x-8" aria-label="Tabs">
                    <button onClick={() => setTab('single')} className={`${tab === 'single' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Nhập từng câu</button>
                    <button onClick={() => setTab('bulk_manual')} className={`${tab === 'bulk_manual' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Nhập hàng loạt (Thủ công)</button>
                    <button onClick={() => setTab('bulk_ai')} className={`${tab === 'bulk_ai' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Tạo bằng AI (Hàng loạt)</button>
                    <button onClick={() => setTab('file_ai')} className={`${tab === 'file_ai' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Nhập từ File (AI)</button>
                </nav>
            </div>

            {tab === 'single' && (
                <form onSubmit={handleSubmit} className="space-y-8">
                    {/* Step 1: Classification */}
                    <div className="bg-gray-900/50 p-6 rounded-lg space-y-6">
                        <h3 className="text-xl font-bold text-indigo-400 border-b border-gray-700 pb-3 mb-6 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">1</span>
                            Phân loại & Cấu hình
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Môn học</label>
                                <div className="flex gap-2">
                                    <select value={selectedSubject} onChange={e => setSelectedSubject(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required>
                                        <option value="">-- Chọn môn học --</option>
                                        {subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                    </select>
                                    <button type="button" onClick={() => setIsAddSubjectModalOpen(true)} className="p-2 bg-indigo-600 rounded-md shrink-0"><PlusIcon /></button>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Bài học</label>
                                <div className="flex gap-2">
                                    <select value={selectedLesson} onChange={e => setSelectedLesson(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required disabled={!selectedSubject}>
                                        <option value="">-- Chọn bài học --</option>
                                        {filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}
                                    </select>
                                    <button type="button" onClick={() => setIsAddLessonModalOpen(true)} className="p-2 bg-indigo-600 rounded-md shrink-0" disabled={!selectedSubject}><PlusIcon /></button>
                                </div>
                            </div>
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Loại câu hỏi</label>
                                <select id="questionType" value={questionType} onChange={e => setQuestionType(e.target.value as QuestionType)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3">
                                    <option value="multiple_choice">Trắc nghiệm (1 đáp án)</option>
                                    <option value="multiple_select">Trắc nghiệm (Nhiều đáp án)</option>
                                    <option value="true_false">Đúng/Sai</option>
                                    <option value="true_false_multi">Đúng/Sai (Nhiều mệnh đề)</option>
                                    <option value="matching">Nối cột</option>
                                    <option value="fill_in_blank">Điền vào chỗ trống</option>
                                    <option value="reading_comprehension">Đọc hiểu</option>
                                </select>
                            </div>
                            {questionType !== 'reading_comprehension' && (
                                <div>
                                    <label className="block text-sm font-medium text-gray-300 mb-1">Mức độ</label>
                                    <select value={difficulty} onChange={e => setDifficulty(e.target.value as any)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3">
                                        <option>Nhận biết</option><option>Thông hiểu</option><option>Vận dụng</option><option>Vận dụng cao</option>
                                    </select>
                                </div>
                            )}
                            <div>
                                <label className="block text-sm font-medium text-gray-300 mb-1">Điểm {questionType === 'reading_comprehension' && '(tự động)'}</label>
                                <input type="number" value={points} onChange={e => setPoints(parseFloat(e.target.value) || 1)} step="any" min="0" className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" disabled={questionType === 'reading_comprehension'} />
                            </div>
                        </div>
                    </div>

                    {/* Step 2: Content */}
                     <div className="bg-gray-900/50 p-6 rounded-lg space-y-6">
                        <h3 className="text-xl font-bold text-indigo-400 border-b border-gray-700 pb-3 mb-6 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">2</span>
                            Soạn nội dung
                        </h3>
                        <div className="grid grid-cols-1 lg:grid-cols-5 gap-8">
                           <div className="lg:col-span-3">
                                <div className="flex items-center gap-2">
                                     <h4 className="text-base font-semibold text-gray-200">
                                        {questionType === 'reading_comprehension' ? 'Nội dung đoạn văn' : 'Nội dung câu hỏi'}
                                     </h4>
                                     <button
                                        type="button"
                                        onClick={() => setIsAiSuggestionModalOpen(true)}
                                        disabled={!selectedSubject || !selectedLesson}
                                        className="p-1.5 rounded-full bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600/40 disabled:opacity-50 disabled:cursor-not-allowed"
                                        title="Gợi ý câu hỏi bằng AI"
                                      >
                                        <SparklesIcon className="h-4 w-4" />
                                     </button>
                                </div>
                                <div className="mt-2">
                                  <MathInput label="" value={questionText} onChange={setQuestionText} onOpenPalette={() => openFormulaModal(setQuestionText, questionTextRef)} textareaRef={questionTextRef} rows={questionType === 'reading_comprehension' ? 12 : 5} />
                                </div>
                           </div>
                           <div className="lg:col-span-2 space-y-2">
                                <label className="block text-base font-semibold text-gray-200">Hình ảnh (tùy chọn)</label>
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
                    </div>

                    {/* Step 3: Answers & Explanation */}
                     <div className="bg-gray-900/50 p-6 rounded-lg space-y-6">
                        <h3 className="text-xl font-bold text-indigo-400 border-b border-gray-700 pb-3 mb-6 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">3</span>
                            Đáp án & Lời giải
                        </h3>
                        {renderQuestionTypeSpecificFields()}
                        <div className="mt-6 pt-6 border-t border-gray-700">
                           <MathInput label="Lời giải thích (hiển thị khi xem lại bài)" value={explanation} onChange={setExplanation} onOpenPalette={() => openFormulaModal(setExplanation, explanationRef)} textareaRef={explanationRef} rows={4}/>
                        </div>
                    </div>

                    <div className="flex justify-end gap-4 pt-6 border-t border-gray-700">
                      <button type="button" onClick={resetForm} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-3 px-6 rounded-md">Xóa</button>
                      <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-3 px-6 rounded-md">Lưu câu hỏi</button>
                    </div>
                </form>
            )}
            
            {tab === 'bulk_manual' && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="flex gap-2"><select value={manualBulkSubject} onChange={e => setManualBulkSubject(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required><option value="">-- Chọn môn học --</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button type="button" onClick={() => setIsAddSubjectModalOpen(true)} className="p-2 bg-indigo-600 rounded-md"><PlusIcon /></button></div>
                        <div className="flex gap-2"><select value={manualBulkLesson} onChange={e => setManualBulkLesson(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required disabled={!manualBulkSubject}><option value="">-- Chọn bài học --</option>{filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select><button type="button" onClick={() => setIsAddLessonModalOpen(true)} className="p-2 bg-indigo-600 rounded-md" disabled={!manualBulkSubject}><PlusIcon /></button></div>
                    </div>
                    <textarea 
                        value={manualBulkText} 
                        onChange={e => setManualBulkText(e.target.value)} 
                        rows={15} 
                        placeholder={manualBulkPlaceholder} 
                        className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-sm font-mono placeholder:text-gray-500 placeholder:whitespace-pre-wrap">
                    </textarea>
                    <button onClick={handleParseManualBulk} disabled={isParsingManual} className="w-full flex justify-center items-center gap-2 bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500">{isParsingManual ? 'Đang phân tích...' : 'Phân tích & Xem trước'}</button>
                    
                     {(parsedQuestions.questions.length > 0 || parsedQuestions.errors.length > 0) && (
                        <div className="space-y-4 pt-4 border-t border-gray-700">
                             <h3 className="text-lg font-semibold">Kết quả phân tích</h3>
                            {parsedQuestions.errors.length > 0 && (
                                <div className="bg-red-900/50 p-3 rounded-md text-sm">
                                    <h4 className="font-bold text-red-400 mb-2">Các lỗi đã tìm thấy:</h4>
                                    <ul className="list-disc list-inside space-y-1 text-red-300">
                                        {parsedQuestions.errors.map((err, i) => <li key={i}>{err}</li>)}
                                    </ul>
                                </div>
                            )}
                            {parsedQuestions.questions.map((q, i) => (
                                <div key={i} className="bg-gray-700/50 p-3 rounded-md text-sm">
                                    <div className="flex justify-between items-start">
                                        <p className="font-bold flex-grow pr-4">{i+1}. <MathRenderer text={q.questionText} /></p>
                                        <span className={`px-1.5 py-0.5 text-xs font-bold rounded shrink-0 ${getDifficultyClass(q.difficulty)}`}>{q.difficulty}</span>
                                    </div>
                                    <div className="pl-4 mt-2 space-y-1">
                                        {(() => {
                                            switch (q.type) {
                                                case 'multiple_choice':
                                                    return (q as Omit<MultipleChoiceQuestion, 'id'>).answers.map((ans, j) => <p key={j} className={(q as Omit<MultipleChoiceQuestion, 'id'>).correctAnswerIndex === j ? 'text-green-400' : ''}>{String.fromCharCode(65 + j)}. <MathRenderer text={ans.text} /></p>);
                                                case 'multiple_select':
                                                    return (q as Omit<MultipleSelectQuestion, 'id'>).answers.map((ans, j) => <p key={j} className={(q as Omit<MultipleSelectQuestion, 'id'>).correctAnswerIndices.includes(j) ? 'text-green-400' : ''}>{String.fromCharCode(65 + j)}. <MathRenderer text={ans.text} /></p>);
                                                case 'true_false':
                                                    return <p>Đáp án đúng: <span className="font-bold text-green-400">{(q as Omit<TrueFalseQuestion, 'id'>).correctAnswer ? 'Đúng' : 'Sai'}</span></p>;
                                                case 'fill_in_blank':
                                                    return <p>Đáp án đúng: <span className="font-bold text-green-400">{(q as Omit<FillInBlankQuestion, 'id'>).correctAnswers[0].join('; ')}</span></p>;
                                                default:
                                                    return <p className="text-yellow-400">Không thể xem trước loại câu hỏi này.</p>;
                                            }
                                        })()}
                                    </div>
                                </div>
                            ))}
                            <button onClick={handleSaveManualBulk} disabled={parsedQuestions.questions.length === 0} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500 disabled:cursor-not-allowed">Lưu các câu hỏi đã phân tích ({parsedQuestions.questions.length})</button>
                        </div>
                    )}
                </div>
            )}

            {tab === 'bulk_ai' && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="flex gap-2"><select value={aiBulkSubject} onChange={e => setAiBulkSubject(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required><option value="">-- Chọn môn học --</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button type="button" onClick={() => setIsAddSubjectModalOpen(true)} className="p-2 bg-indigo-600 rounded-md"><PlusIcon /></button></div>
                        <div className="flex gap-2"><select value={aiBulkLesson} onChange={e => setAiBulkLesson(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required disabled={!aiBulkSubject}><option value="">-- Chọn bài học --</option>{filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select><button type="button" onClick={() => setIsAddLessonModalOpen(true)} className="p-2 bg-indigo-600 rounded-md" disabled={!aiBulkSubject}><PlusIcon /></button></div>
                    </div>

                    <div className="bg-gray-900/50 p-4 rounded-md space-y-4">
                        <h4 className="text-sm font-medium text-gray-300">Nguồn kiến thức</h4>
                        <div className="flex gap-2 p-1 bg-gray-700 rounded-lg">
                            <button type="button" onClick={() => setAiInputMode('text')} className={`w-full py-1.5 px-3 rounded-md text-sm font-medium transition-colors ${aiInputMode === 'text' ? 'bg-indigo-600 text-white shadow' : 'text-gray-300 hover:bg-gray-600/50'}`}>Văn bản</button>
                            <button type="button" onClick={() => setAiInputMode('image')} className={`w-full py-1.5 px-3 rounded-md text-sm font-medium transition-colors ${aiInputMode === 'image' ? 'bg-indigo-600 text-white shadow' : 'text-gray-300 hover:bg-gray-600/50'}`}>Hình ảnh</button>
                        </div>
                        
                        {aiInputMode === 'text' ? (
                             <textarea value={aiBulkText} onChange={e => setAiBulkText(e.target.value)} rows={8} placeholder="Dán nội dung, kiến thức chung cho các câu hỏi vào đây..." className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-sm"></textarea>
                        ) : (
                            <div className="space-y-3">
                                <div className="p-4 border-2 border-dashed border-gray-600 rounded-lg text-center">
                                    {aiBulkImage ? (
                                        <div>
                                            <img src={aiBulkImage} alt="Xem trước" className="max-h-40 object-contain rounded-md border border-gray-600 mx-auto" />
                                            <button onClick={() => { setAiBulkImage(null); setAiInputMode('text'); }} className="mt-2 flex items-center gap-1 mx-auto text-xs bg-red-800/80 hover:bg-red-800 px-2 py-1 rounded-md"><XIcon className="h-4 w-4" /> Xóa ảnh</button>
                                        </div>
                                    ) : (
                                        <div>
                                            <UploadIcon className="h-8 w-8 text-gray-500 mx-auto mb-2" />
                                            <button type="button" onClick={() => setIsAiBulkUploadModalOpen(true)} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-md text-sm cursor-pointer">
                                                Tải ảnh lên
                                            </button>
                                            <p className="text-xs text-gray-500 mt-2">Hỗ trợ tải tệp, dán link & Ctrl+V. Tối đa 4MB.</p>
                                        </div>
                                    )}
                                </div>
                                <textarea value={aiBulkText} onChange={e => setAiBulkText(e.target.value)} rows={3} placeholder="Nhập yêu cầu hoặc câu hỏi gợi ý cho AI dựa trên hình ảnh..." className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-sm"></textarea>
                            </div>
                        )}
                    </div>
                    
                    <div className="bg-gray-900/50 p-4 rounded-md">
                        <h4 className="text-sm font-medium text-gray-300 mb-2">Nhập số lượng câu hỏi cần tạo cho mỗi mức độ (Hỗ trợ nhiều loại câu hỏi)</h4>
                        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                            {difficultyLevels.map(level => (
                                <div key={level}>
                                    <label className="block text-xs text-gray-400 mb-1">{level}</label>
                                    <input
                                        type="number"
                                        min="0"
                                        value={aiBulkDifficultyMatrix[level] || ''}
                                        onChange={e => {
                                            const count = parseInt(e.target.value, 10);
                                            setAiBulkDifficultyMatrix(produce(draft => {
                                                if (Number.isInteger(count) && count > 0) {
                                                    draft[level] = count;
                                                } else {
                                                    delete draft[level];
                                                }
                                            }));
                                        }}
                                        className="w-full bg-gray-700 border border-gray-600 rounded-md py-1 px-2"
                                        placeholder="0"
                                    />
                                </div>
                            ))}
                        </div>
                    </div>
                     <button onClick={handleGenerateBulkFromAi} disabled={isGeneratingAi} className="w-full flex justify-center items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500"><SparklesIcon />{isGeneratingAi ? 'AI đang xử lý...' : 'Tạo câu hỏi bằng AI'}</button>
                    
                    {generatedAiQuestions.length > 0 && (
                        <div className="space-y-4 pt-4 border-t border-gray-700">
                             <h3 className="text-lg font-semibold">Câu hỏi do AI tạo (Xem lại trước khi lưu)</h3>
                            {generatedAiQuestions.map((q, i) => (
                                <div key={i} className="bg-gray-700/50 p-3 rounded-md text-sm">
                                    <div className="flex justify-between items-start">
                                        <p className="font-bold flex-grow pr-4">{i+1}. <MathRenderer text={q.questionText} /></p>
                                        <span className={`px-1.5 py-0.5 text-xs font-bold rounded shrink-0 ${getDifficultyClass(q.difficulty)}`}>{q.difficulty}</span>
                                    </div>
                                    <div className="pl-4 mt-2 space-y-1">
                                        {(() => {
                                            switch (q.type) {
                                                case 'multiple_choice':
                                                    return (q as Omit<MultipleChoiceQuestion, 'id'>).answers.map((ans, j) => <p key={j} className={(q as Omit<MultipleChoiceQuestion, 'id'>).correctAnswerIndex === j ? 'text-green-400' : ''}>{String.fromCharCode(65 + j)}. <MathRenderer text={ans.text} /></p>);
                                                case 'multiple_select':
                                                    return (q as Omit<MultipleSelectQuestion, 'id'>).answers.map((ans, j) => <p key={j} className={(q as Omit<MultipleSelectQuestion, 'id'>).correctAnswerIndices.includes(j) ? 'text-green-400' : ''}>{String.fromCharCode(65 + j)}. <MathRenderer text={ans.text} /></p>);
                                                case 'true_false':
                                                    return <p>Đáp án đúng: <span className="font-bold text-green-400">{(q as Omit<TrueFalseQuestion, 'id'>).correctAnswer ? 'Đúng' : 'Sai'}</span></p>;
                                                case 'fill_in_blank':
                                                    return <p>Đáp án đúng: <span className="font-bold text-green-400">{(q as Omit<FillInBlankQuestion, 'id'>).correctAnswers[0].join('; ')}</span></p>;
                                                default:
                                                    return <p className="text-yellow-400">Không thể xem trước loại câu hỏi này.</p>;
                                            }
                                        })()}
                                    </div>
                                </div>
                            ))}
                            <button onClick={handleSaveGeneratedAi} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-md">Lưu các câu hỏi đã tạo</button>
                        </div>
                    )}
                </div>
            )}
            
            {tab === 'file_ai' && (
                <div className="space-y-6">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                        <div className="flex gap-2"><select value={fileAiSubject} onChange={e => setFileAiSubject(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required><option value="">-- Chọn môn học --</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select><button type="button" onClick={() => setIsAddSubjectModalOpen(true)} className="p-2 bg-indigo-600 rounded-md"><PlusIcon /></button></div>
                        <div className="flex gap-2"><select value={fileAiLesson} onChange={e => setFileAiLesson(e.target.value)} className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required disabled={!fileAiSubject}><option value="">-- Chọn bài học để lưu câu hỏi --</option>{filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select><button type="button" onClick={() => setIsAddLessonModalOpen(true)} className="p-2 bg-indigo-600 rounded-md" disabled={!fileAiSubject}><PlusIcon /></button></div>
                    </div>

                    <div className="bg-gray-900/50 p-4 rounded-md space-y-3">
                         <div>
                            <p className="text-sm text-gray-300">Để có kết quả tốt nhất, hãy sử dụng tệp mẫu của chúng tôi để điền câu hỏi.</p>
                            <button type="button" onClick={handleDownloadTemplate} className="text-sm text-indigo-400 hover:underline mt-1">Tải về file mẫu (.docx)</button>
                        </div>
                        <div className="bg-yellow-900/50 border border-yellow-700 text-yellow-200 text-sm p-3 rounded-md">
                            <strong>Lưu ý quan trọng:</strong> Sau khi điền xong file Word, bạn cần <strong>Lưu tệp dưới dạng PDF (Save As PDF)</strong> trước khi tải lên. Gemini AI chỉ có thể đọc các tệp PDF, TXT và Markdown.
                        </div>
                        <div className="mt-1 flex justify-center px-6 pt-5 pb-6 border-2 border-gray-600 border-dashed rounded-md">
                            <div className="space-y-1 text-center">
                                <FileTextIcon className="mx-auto h-12 w-12 text-gray-500" />
                                <div className="flex text-sm text-gray-400">
                                    <label htmlFor="file-ai-input" className="relative cursor-pointer bg-gray-700 rounded-md font-medium text-indigo-400 hover:text-indigo-300 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-offset-gray-800 focus-within:ring-indigo-500 px-2">
                                        <span>Chọn một tệp</span>
                                        <input id="file-ai-input" name="file-ai-input" type="file" className="sr-only" ref={fileAiInputRef} onChange={handleFileChange} accept=".pdf,.txt,.md,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown,application/pdf" />
                                    </label>
                                    <p className="pl-1">hoặc kéo và thả</p>
                                </div>
                                {uploadedFile ? (
                                    <p className="text-xs text-green-400">{uploadedFile.name} ({(uploadedFile.size / 1024).toFixed(2)} KB)</p>
                                ): (
                                    <p className="text-xs text-gray-500">Hỗ trợ PDF, TXT, MD. Tối đa 4MB.</p>
                                )}
                            </div>
                        </div>
                    </div>

                    <button onClick={handleParseFileWithAi} disabled={isParsingFile || !uploadedFile} className="w-full flex justify-center items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500 disabled:cursor-wait">
                        <SparklesIcon />
                        {isParsingFile ? 'AI đang phân tích tệp...' : 'Phân tích File & Tạo câu hỏi'}
                    </button>

                    {(parsedFileQuestions.length > 0 || fileParseError) && (
                        <div className="space-y-4 pt-4 border-t border-gray-700">
                            <h3 className="text-lg font-semibold">Kết quả từ AI</h3>
                            {fileParseError && (
                                <div className="bg-red-900/50 p-3 rounded-md text-sm text-red-300">
                                    <h4 className="font-bold text-red-400 mb-2">Thông báo:</h4>
                                    <p>{fileParseError}</p>
                                </div>
                            )}
                            {parsedFileQuestions.map((q, i) => (
                                <div key={i} className="bg-gray-700/50 p-3 rounded-md text-sm">
                                    <div className="flex justify-between items-start">
                                        <p className="font-bold flex-grow pr-4">{i+1}. <MathRenderer text={q.questionText} /></p>
                                        <span className={`px-1.5 py-0.5 text-xs font-bold rounded shrink-0 ${getDifficultyClass(q.difficulty)}`}>{q.difficulty}</span>
                                    </div>
                                    <div className="pl-4 mt-2 space-y-1">
                                      {(() => {
                                            switch (q.type) {
                                                case 'multiple_choice':
                                                    return (q as Omit<MultipleChoiceQuestion, 'id'>).answers.map((ans, j) => <p key={j} className={(q as Omit<MultipleChoiceQuestion, 'id'>).correctAnswerIndex === j ? 'text-green-400' : ''}>{String.fromCharCode(65 + j)}. <MathRenderer text={ans.text} /></p>);
                                                case 'multiple_select':
                                                    return (q as Omit<MultipleSelectQuestion, 'id'>).answers.map((ans, j) => <p key={j} className={(q as Omit<MultipleSelectQuestion, 'id'>).correctAnswerIndices.includes(j) ? 'text-green-400' : ''}>{String.fromCharCode(65 + j)}. <MathRenderer text={ans.text} /></p>);
                                                case 'true_false':
                                                    return <p>Đáp án đúng: <span className="font-bold text-green-400">{(q as Omit<TrueFalseQuestion, 'id'>).correctAnswer ? 'Đúng' : 'Sai'}</span></p>;
                                                case 'fill_in_blank':
                                                    return <p>Đáp án đúng: <span className="font-bold text-green-400">{(q as Omit<FillInBlankQuestion, 'id'>).correctAnswers[0].join('; ')}</span></p>;
                                                default:
                                                    return <p className="text-yellow-400">Không thể xem trước loại câu hỏi này.</p>;
                                            }
                                        })()}
                                    </div>
                                </div>
                            ))}
                            {parsedFileQuestions.length > 0 && (
                                <button onClick={handleSaveFileAiQuestions} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-md">
                                    Lưu {parsedFileQuestions.length} câu hỏi đã tạo
                                </button>
                            )}
                        </div>
                    )}
                </div>
            )}
        </div>
        
        {/* Modals */}
        {isAddSubjectModalOpen && (<div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50"><div className="bg-gray-800 p-6 rounded-lg w-full max-w-sm space-y-4"><h3 className="font-bold text-lg">Thêm môn học mới</h3><input type="text" value={newSubjectName} onChange={e => setNewSubjectName(e.target.value)} className="w-full bg-gray-700 rounded-md p-2" placeholder="Tên môn học" autoFocus /><div className="flex justify-end gap-2"><button onClick={() => setIsAddSubjectModalOpen(false)} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button><button onClick={handleAddSubject} className="bg-indigo-600 px-4 py-2 rounded-md">Thêm</button></div></div></div>)}
        {isAddLessonModalOpen && (<div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50"><div className="bg-gray-800 p-6 rounded-lg w-full max-w-sm space-y-4"><h3 className="font-bold text-lg">Thêm bài học mới</h3><input type="text" value={newLessonName} onChange={e => setNewLessonName(e.target.value)} className="w-full bg-gray-700 rounded-md p-2" placeholder="Tên bài học" autoFocus /><div className="flex justify-end gap-2"><button onClick={() => setIsAddLessonModalOpen(false)} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button><button onClick={handleAddLesson} className="bg-indigo-600 px-4 py-2 rounded-md">Thêm</button></div></div></div>)}
        {isFormulaModalOpen && <FormulaPaletteModal onInsert={handleInsertFormula} onClose={() => setIsFormulaModalOpen(false)} />}
        {isCropModalOpen && originalImageUrl && <ImageCropModal imageUrl={originalImageUrl} onClose={() => setIsCropModalOpen(false)} onCropComplete={handleCropComplete} />}
        {isSubQuestionModalOpen && <SubQuestionModal subQuestion={editingSubQuestionIndex !== null ? readingSubQuestions[editingSubQuestionIndex] : null} onSave={handleSaveSubQuestion} onClose={() => { setIsSubQuestionModalOpen(false); setEditingSubQuestionIndex(null); }} />}
        <AiSuggestionModal isOpen={isAiSuggestionModalOpen} onClose={() => setIsAiSuggestionModalOpen(false)} onSubmit={handleGenerateSingleAiQuestion} isLoading={isGeneratingSuggestion} />
        {isUploadModalOpen && (
            <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
              <div className="bg-gray-800 p-6 rounded-lg w-full max-w-lg space-y-4" onPaste={handlePaste}>
                <div className="flex justify-between items-center">
                    <h3 className="font-bold text-lg">Thêm hình ảnh</h3>
                    <button onClick={() => setIsUploadModalOpen(false)} className="p-1 rounded-full hover:bg-gray-700"><XIcon /></button>
                </div>
                
                <div className="bg-gray-900/50 p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer hover:border-indigo-500 transition-colors" onClick={() => fileInputRef.current?.click()}>
                    <p className="font-semibold">Dán ảnh (Ctrl+V) hoặc nhấp để chọn tệp</p>
                    <p className="text-sm text-gray-400 mt-1">Kéo và thả sẽ sớm được hỗ trợ</p>
                </div>
                <input type="file" ref={fileInputRef} onChange={handleFileSelect} className="hidden" accept="image/*" />

                <div className="flex items-center gap-4">
                    <hr className="flex-grow border-gray-600"/>
                    <span className="text-gray-500 text-sm">HOẶC</span>
                    <hr className="flex-grow border-gray-600"/>
                </div>

                <div>
                    <label htmlFor="imageUrlInput" className="block text-sm font-medium text-gray-300 mb-1">
                        Dán link ảnh vào đây
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="imageUrlInput"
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
        {isAiBulkUploadModalOpen && (
            <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
              <div className="bg-gray-800 p-6 rounded-lg w-full max-w-lg space-y-4" onPaste={handleAiBulkPaste}>
                <div className="flex justify-between items-center">
                    <h3 className="font-bold text-lg">Thêm hình ảnh cho AI</h3>
                    <button onClick={() => setIsAiBulkUploadModalOpen(false)} className="p-1 rounded-full hover:bg-gray-700"><XIcon /></button>
                </div>
                
                <div className="bg-gray-900/50 p-8 border-2 border-dashed border-gray-600 rounded-lg text-center cursor-pointer hover:border-indigo-500 transition-colors" onClick={() => aiBulkFileInputRef.current?.click()}>
                    <p className="font-semibold">Dán ảnh (Ctrl+V) hoặc nhấp để chọn tệp</p>
                    <p className="text-sm text-gray-400 mt-1">Tối đa 4MB</p>
                </div>
                <input type="file" ref={aiBulkFileInputRef} onChange={(e) => handleAiBulkImageSelected(e.target.files?.[0] || null)} className="hidden" accept="image/*" />

                <div className="flex items-center gap-4">
                    <hr className="flex-grow border-gray-600"/>
                    <span className="text-gray-500 text-sm">HOẶC</span>
                    <hr className="flex-grow border-gray-600"/>
                </div>

                <div>
                    <label htmlFor="aiBulkImageUrlInput" className="block text-sm font-medium text-gray-300 mb-1">
                        Dán link ảnh vào đây
                    </label>
                    <div className="flex gap-2">
                        <input
                            id="aiBulkImageUrlInput"
                            type="url"
                            value={aiBulkImageUrlInput}
                            onChange={(e) => setAiBulkImageUrlInput(e.target.value)}
                            placeholder="https://example.com/image.png"
                            className="w-full bg-gray-700 border border-gray-600 rounded-md px-3 py-2"
                        />
                        <button onClick={handleAiBulkUrlUpload} disabled={isAiBulkUrlLoading} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500 disabled:cursor-wait shrink-0">
                            {isAiBulkUrlLoading ? '...' : 'Tải'}
                        </button>
                    </div>
                </div>
              </div>
            </div>
        )}
    </div>
  );
};

export default AddQuestionsView;