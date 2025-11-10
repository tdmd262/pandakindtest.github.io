import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Question, Subject, Lesson, QuestionType, Exam } from '../types';
import { PencilIcon, TrashIcon, SearchIcon, ExportIcon, ChevronDownIcon } from './Icons';
import MathRenderer from './MathRenderer';
import EditQuestionModal from './EditQuestionModal';
import { exportQuestionsToDocx, exportQuestionsAsExamDocx, exportQuestionsForImportDocx } from '../utils/docx-exporter';

interface QuestionBankViewProps {
  questions: Question[];
  subjects: Subject[];
  lessons: Lesson[];
  updateQuestion: (question: Question) => void;
  deleteQuestion: (questionId: string) => void;
  requestConfirmation: (title: string, message: React.ReactNode, onConfirm: () => void) => void;
}

const ITEMS_PER_PAGE = 20;

const getDifficultyClass = (difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao') => {
    switch(difficulty) {
        case 'Nhận biết': return 'bg-green-600 text-green-100';
        case 'Thông hiểu': return 'bg-blue-600 text-blue-100';
        case 'Vận dụng': return 'bg-yellow-600 text-yellow-100';
        case 'Vận dụng cao': return 'bg-red-600 text-red-100';
        default: return 'bg-gray-500 text-gray-100';
    }
};

const QuestionTypeBadge: React.FC<{ type: Question['type'] }> = ({ type }) => {
  const typeInfo: Record<Question['type'], { label: string; color: string }> = {
    multiple_choice: { label: 'Trắc nghiệm', color: 'bg-sky-600' },
    multiple_select: { label: 'Nhiều ĐA', color: 'bg-sky-700' },
    true_false: { label: 'Đúng/Sai', color: 'bg-teal-600' },
    true_false_multi: { label: 'Nhiều Đ/S', color: 'bg-teal-700' },
    matching: { label: 'Nối cặp', color: 'bg-purple-600' },
    fill_in_blank: { label: 'Điền trống', color: 'bg-amber-600' },
    reading_comprehension: { label: 'Đọc hiểu', color: 'bg-rose-600' },
  };
  const { label, color } = typeInfo[type] || { label: 'Không rõ', color: 'bg-gray-500' };
  return <span className={`px-2 py-1 text-xs font-semibold rounded-full text-white ${color} shrink-0`} title={label}>{label}</span>;
};

const questionTypeOptions: { value: QuestionType; label: string }[] = [
    { value: 'multiple_choice', label: 'Trắc nghiệm (1 đáp án)' },
    { value: 'multiple_select', label: 'Trắc nghiệm (Nhiều đáp án)' },
    { value: 'true_false', label: 'Đúng/Sai' },
    { value: 'true_false_multi', label: 'Đúng/Sai (Nhiều mệnh đề)' },
    { value: 'matching', label: 'Nối cột' },
    { value: 'fill_in_blank', label: 'Điền vào chỗ trống' },
    { value: 'reading_comprehension', label: 'Đọc hiểu' },
];

const difficultyOptions: Question['difficulty'][] = ['Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao'];


const QuestionBankView: React.FC<QuestionBankViewProps> = ({ questions, subjects, lessons, updateQuestion, deleteQuestion, requestConfirmation }) => {
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedSubject, setSelectedSubject] = useState('');
    const [selectedLesson, setSelectedLesson] = useState('');
    const [selectedType, setSelectedType] = useState<QuestionType | ''>('');
    const [selectedDifficulty, setSelectedDifficulty] = useState<Question['difficulty'] | ''>('');
    const [currentPage, setCurrentPage] = useState(1);
    const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
    const [isExporting, setIsExporting] = useState(false);
    const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
    const exportMenuRef = useRef<HTMLDivElement>(null);
    const [selectMode, setSelectMode] = useState(false);
    const [selectedQuestionIds, setSelectedQuestionIds] = useState<string[]>([]);

    const lessonMap = useMemo(() => new Map(lessons.map(l => [l.id, l])), [lessons]);
    const subjectMap = useMemo(() => new Map(subjects.map(s => [s.id, s])), [subjects]);

    const filteredLessons = useMemo(() => {
        if (!selectedSubject) return [];
        return lessons.filter(l => l.subjectId === selectedSubject);
    }, [selectedSubject, lessons]);

    useEffect(() => {
        setSelectedLesson('');
    }, [selectedSubject]);

    const filteredQuestions = useMemo(() => {
        return questions.filter(q => {
            if (searchQuery && !q.questionText.toLowerCase().includes(searchQuery.toLowerCase())) return false;
            if (selectedType && q.type !== selectedType) return false;
            if (selectedDifficulty && q.difficulty !== selectedDifficulty) return false;
            if (selectedLesson && q.lessonId !== selectedLesson) return false;
            if (selectedSubject && !selectedLesson) {
                const lesson = lessonMap.get(q.lessonId);
                if (!lesson || lesson.subjectId !== selectedSubject) return false;
            }
            return true;
        });
    }, [questions, searchQuery, selectedSubject, selectedLesson, selectedType, selectedDifficulty, lessonMap]);

    const questionsForExport = useMemo(() => {
        if (!selectMode) {
            return filteredQuestions;
        }
        const selectionSet = new Set(selectedQuestionIds);
        return questions.filter(q => selectionSet.has(q.id));
    }, [selectMode, selectedQuestionIds, filteredQuestions, questions]);

    const totalPages = Math.ceil(filteredQuestions.length / ITEMS_PER_PAGE);
    const paginatedQuestions = useMemo(() => {
        const start = (currentPage - 1) * ITEMS_PER_PAGE;
        const end = start + ITEMS_PER_PAGE;
        return filteredQuestions.slice(start, end);
    }, [filteredQuestions, currentPage]);
    
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (exportMenuRef.current && !exportMenuRef.current.contains(event.target as Node)) {
                setIsExportMenuOpen(false);
            }
        };
        document.addEventListener("mousedown", handleClickOutside);
        return () => document.removeEventListener("mousedown", handleClickOutside);
    }, []);

    const handleToggleSelection = (questionId: string) => {
        setSelectedQuestionIds(prev =>
            prev.includes(questionId)
                ? prev.filter(id => id !== questionId)
                : [...prev, questionId]
        );
    };

    const handleSaveEditedQuestion = (updatedQuestion: Question) => {
        updateQuestion(updatedQuestion);
        setEditingQuestion(null);
    };

    const handleExport = async (exportFunc: (questions: Question[]) => Promise<void>) => {
        if (questionsForExport.length === 0) {
            alert("Không có câu hỏi nào được chọn hoặc phù hợp với bộ lọc để xuất.");
            return;
        }
        setIsExporting(true);
        setIsExportMenuOpen(false);
        try {
            await exportFunc(questionsForExport);
        } catch (error) {
            console.error("Failed to export questions to Word:", error);
            alert(`Đã xảy ra lỗi khi xuất file Word: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
        } finally {
            setIsExporting(false);
        }
    };
    
    const handleExportAsExam = async () => {
        if (questionsForExport.length === 0) {
            alert("Không có câu hỏi nào được chọn hoặc phù hợp với bộ lọc để xuất.");
            return;
        }
        setIsExporting(true);
        setIsExportMenuOpen(false);
        try {
            const dummyExam: Exam = {
                id: `export-${Date.now()}`,
                name: 'Đề thi từ Ngân hàng câu hỏi',
                timeLimitMinutes: 60,
                sections: [{
                    id: 'section-1',
                    title: 'Phần 1',
                    description: 'Các câu hỏi được xuất từ ngân hàng câu hỏi.',
                    questionIds: questionsForExport.map(q => q.id)
                }],
                questionPoints: questionsForExport.reduce((acc, q) => {
                    acc[q.id] = q.points;
                    return acc;
                }, {} as Record<string, number>)
            };
            await exportQuestionsAsExamDocx(questionsForExport, dummyExam);
        } catch (error) {
            console.error("Failed to export questions as exam to Word:", error);
            alert(`Đã xảy ra lỗi khi xuất file Word: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
        } finally {
            setIsExporting(false);
        }
    };

    useEffect(() => {
        setCurrentPage(1);
    }, [searchQuery, selectedSubject, selectedLesson, selectedType, selectedDifficulty]);

    return (
        <div className="space-y-6">
            <div className="flex justify-between items-center">
                <h2 className="text-3xl font-bold text-indigo-400">Ngân hàng câu hỏi</h2>
                <div className="flex items-center gap-4">
                     <button
                        onClick={() => {
                            setSelectMode(prev => !prev);
                            setSelectedQuestionIds([]); // Reset on toggle
                        }}
                        className={`px-4 py-2 rounded-md font-semibold text-sm ${
                            selectMode
                                ? 'bg-red-600 hover:bg-red-700'
                                : 'bg-gray-600 hover:bg-gray-500'
                        }`}
                    >
                        {selectMode ? 'Hủy chọn' : 'Chọn để xuất'}
                    </button>
                    <div className="relative" ref={exportMenuRef}>
                        <button
                            onClick={() => setIsExportMenuOpen(prev => !prev)}
                            disabled={isExporting || questionsForExport.length === 0}
                            className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-md text-sm flex items-center gap-2 disabled:bg-gray-500 disabled:cursor-wait"
                        >
                            {isExporting ? 'Đang xuất...' : <><ExportIcon/> Xuất ra Word ({questionsForExport.length})</>}
                            <ChevronDownIcon className="h-4 w-4" />
                        </button>
                        {isExportMenuOpen && (
                            <div className="origin-top-right absolute right-0 mt-2 w-64 rounded-md shadow-lg bg-gray-700 ring-1 ring-black ring-opacity-5 z-10">
                                <div className="py-1" role="menu" aria-orientation="vertical">
                                    <a href="#" onClick={(e) => { e.preventDefault(); handleExport(exportQuestionsToDocx); }} className="block px-4 py-2 text-sm text-gray-200 hover:bg-gray-600" role="menuitem">
                                        <p className="font-semibold">Xuất dạng Bảng (Chi tiết)</p>
                                        <p className="text-xs text-gray-400">Lý tưởng để lưu trữ, bao gồm đáp án và giải thích.</p>
                                    </a>
                                    <a href="#" onClick={(e) => { e.preventDefault(); handleExportAsExam(); }} className="block px-4 py-2 text-sm text-gray-200 hover:bg-gray-600" role="menuitem">
                                        <p className="font-semibold">Xuất dạng Đề thi</p>
                                        <p className="text-xs text-gray-400">Chỉ có câu hỏi và lựa chọn, không có đáp án.</p>
                                    </a>
                                     <a href="#" onClick={(e) => { e.preventDefault(); handleExport(exportQuestionsForImportDocx); }} className="block px-4 py-2 text-sm text-gray-200 hover:bg-gray-600" role="menuitem">
                                        <p className="font-semibold">Xuất dạng QuizMaster (Nhập lại)</p>
                                        <p className="text-xs text-gray-400">Dùng để chỉnh sửa hàng loạt và nhập lại vào ứng dụng.</p>
                                    </a>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>


            <div className="bg-gray-800 p-4 rounded-lg shadow-xl space-y-4">
                <div className="relative">
                    <input 
                        type="text"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="Tìm kiếm theo nội dung câu hỏi..."
                        className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-4 pl-10"
                    />
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <SearchIcon className="h-5 w-5 text-gray-400" />
                    </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    <select value={selectedSubject} onChange={e => setSelectedSubject(e.target.value)} className="w-full bg-gray-700 p-2 rounded-md border border-gray-600"><option value="">Tất cả môn học</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                    <select value={selectedLesson} onChange={e => setSelectedLesson(e.target.value)} disabled={!selectedSubject} className="w-full bg-gray-700 p-2 rounded-md border border-gray-600 disabled:opacity-50"><option value="">Tất cả bài học</option>{filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                    <select value={selectedType} onChange={e => setSelectedType(e.target.value as any)} className="w-full bg-gray-700 p-2 rounded-md border border-gray-600"><option value="">Tất cả loại câu hỏi</option>{questionTypeOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                    <select value={selectedDifficulty} onChange={e => setSelectedDifficulty(e.target.value as any)} className="w-full bg-gray-700 p-2 rounded-md border border-gray-600"><option value="">Tất cả mức độ</option>{difficultyOptions.map(d => <option key={d} value={d}>{d}</option>)}</select>
                </div>
            </div>
            
            <div className="bg-gray-800 p-4 rounded-lg shadow-xl">
                 <p className="text-sm text-gray-400 mb-4">
                    {selectMode ? `Đã chọn ${selectedQuestionIds.length} câu hỏi. ` : ''}
                    Hiển thị {paginatedQuestions.length} trên {filteredQuestions.length} câu hỏi.
                 </p>
                {paginatedQuestions.length > 0 ? (
                    <div className="space-y-3">
                        {paginatedQuestions.map(q => {
                            const lesson = lessonMap.get(q.lessonId);
                            const subject = lesson ? subjectMap.get(lesson.subjectId) : null;
                            return (
                                <div key={q.id} className="p-4 bg-gray-700/50 hover:bg-gray-700 rounded-lg text-sm transition-colors">
                                    <div className="flex items-start justify-between gap-4">
                                         {selectMode && (
                                            <div className="pt-1 pr-2">
                                                <input
                                                    type="checkbox"
                                                    checked={selectedQuestionIds.includes(q.id)}
                                                    onChange={() => handleToggleSelection(q.id)}
                                                    className="h-5 w-5 rounded border-gray-500 text-indigo-600 focus:ring-indigo-500 bg-gray-800"
                                                />
                                            </div>
                                        )}
                                        <div className="flex-grow min-w-0">
                                            <p className="text-gray-400 text-xs">{subject?.name} &gt; {lesson?.name}</p>
                                            <p className="mt-1 truncate" title={q.questionText}><MathRenderer text={q.questionText} /></p>
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0 ml-2">
                                            <QuestionTypeBadge type={q.type} />
                                            <span className={`px-1.5 py-0.5 text-xs font-bold rounded ${getDifficultyClass(q.difficulty)}`}>{q.difficulty}</span>
                                            {!selectMode && (
                                                <>
                                                    <button onClick={() => setEditingQuestion(q)} className="p-2 hover:bg-indigo-500/20 rounded-full text-indigo-400 hover:text-indigo-300"><PencilIcon /></button>
                                                    <button onClick={() => requestConfirmation('Xác nhận xóa', `Bạn có chắc muốn xóa câu hỏi: "${q.questionText.substring(0, 50)}..."`, () => deleteQuestion(q.id))} className="p-2 hover:bg-red-500/20 rounded-full text-red-400 hover:text-red-300"><TrashIcon /></button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                ) : (
                    <p className="text-center text-gray-400 py-8">Không tìm thấy câu hỏi nào phù hợp với bộ lọc.</p>
                )}
                 {totalPages > 1 && (
                    <div className="mt-6 flex justify-center items-center gap-4">
                        <button onClick={() => setCurrentPage(p => Math.max(1, p - 1))} disabled={currentPage === 1} className="px-4 py-2 bg-gray-600 rounded disabled:opacity-50">Trước</button>
                        <span className="text-sm">Trang {currentPage} / {totalPages}</span>
                        <button onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} disabled={currentPage === totalPages} className="px-4 py-2 bg-gray-600 rounded disabled:opacity-50">Sau</button>
                    </div>
                )}
            </div>

            {editingQuestion && (
                <EditQuestionModal
                    isOpen={!!editingQuestion}
                    onClose={() => setEditingQuestion(null)}
                    onSave={handleSaveEditedQuestion}
                    question={editingQuestion}
                    subjects={subjects}
                    lessons={lessons}
                />
            )}
        </div>
    );
};

export default QuestionBankView;
