import React, { useState, useMemo } from 'react';
import { produce } from 'immer';
import { Subject, Question, Exam, Lesson, PracticeTarget, Selection } from '../types';
import { ChevronDownIcon, PencilIcon, TrashIcon, SearchIcon, MoveIcon, ExportIcon, LockClosedIcon } from './Icons';
import MathRenderer from './MathRenderer';
import EditQuestionModal from './EditQuestionModal';
import MoveItemsModal from './MoveItemsModal';
import { exportQuestionsToDocx, exportQuestionsAsExamDocx } from '../utils/docx-exporter';

interface PracticeViewProps {
  subjects: Subject[];
  lessons: Lesson[];
  questions: Question[];
  exams: Exam[];
  startPractice: (target: PracticeTarget) => void;
  startExam: (exam: Exam) => void;
  updateQuestionLesson: (questionId: string, newLessonId: string) => void;
  updateQuestion: (question: Question) => void;
  deleteSubject: (subjectId: string) => void;
  deleteLesson: (lessonId: string) => void;
  deleteQuestion: (questionId: string) => void;
  deleteMultipleItems: (selection: Selection) => void;
  moveMultipleItems: (selection: Selection, destinationId: string) => void;
  requestConfirmation: (title: string, message: React.ReactNode, onConfirm: () => void) => void;
}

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

  return (
    <span className={`px-2 py-1 text-xs font-semibold rounded-full text-white ${color} shrink-0`} title={label}>
      {label}
    </span>
  );
};


const PracticeView: React.FC<PracticeViewProps> = ({ subjects, lessons, questions, exams, startPractice, startExam, updateQuestion, deleteSubject, deleteLesson, deleteQuestion, deleteMultipleItems, moveMultipleItems, requestConfirmation }) => {
  const [expanded, setExpanded] = useState<{ [key: string]: boolean }>({});
  const [editingQuestion, setEditingQuestion] = useState<Question | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectMode, setSelectMode] = useState(false);
  const [selection, setSelection] = useState<Selection>({ subjects: [], lessons: [], questions: [] });
  const [isMoveModalOpen, setIsMoveModalOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportingExamId, setExportingExamId] = useState<string | null>(null);

  const getQuestionsByLesson = (lessonId: string) => questions.filter(q => q.lessonId === lessonId);
  const getLessonsBySubject = (subjectId: string) => lessons.filter(l => l.subjectId === subjectId);

  const toggleExpand = (id: string) => {
    setExpanded(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const handleEditQuestion = (question: Question) => {
    setEditingQuestion(question);
  };

  const handleSaveEditedQuestion = (updatedQuestion: Question) => {
    updateQuestion(updatedQuestion);
    setEditingQuestion(null);
  };
  
  const totalQuestionsInSubject = (subjectId: string) => {
      const subjectLessons = getLessonsBySubject(subjectId);
      return subjectLessons.reduce((acc: number, lesson) => acc + getQuestionsByLesson(lesson.id).length, 0);
  }

  const searchedQuestions = useMemo(() => {
    if (!searchQuery.trim()) {
      return [];
    }
    const lowercasedQuery = searchQuery.toLowerCase();
    const lessonMap = new Map(lessons.map(l => [l.id, l]));
    const subjectMap = new Map(subjects.map(s => [s.id, s]));

    return questions
      .filter(q => q.questionText.toLowerCase().includes(lowercasedQuery))
      .map(q => {
        // FIX: The compiler incorrectly infers `lesson` as `unknown`. Casting to `Lesson` allows safe access to its properties.
        const lesson = lessonMap.get(q.lessonId) as Lesson | undefined;
        // FIX: The compiler incorrectly infers `subject` as `unknown`. Casting to `Subject` allows safe access to its properties.
        const subject = lesson ? subjectMap.get(lesson.subjectId) as Subject | undefined : undefined;
        return {
          ...q,
          lessonName: lesson?.name || 'Không xác định',
          subjectName: subject?.name || 'Không xác định',
        };
      });
  }, [searchQuery, questions, lessons, subjects]);

  const handleToggleSelection = (type: keyof Selection, id: string) => {
    setSelection(produce(draft => {
        const list = draft[type] as string[];
        const index = list.indexOf(id);
        if (index > -1) {
            list.splice(index, 1);
        } else {
            list.push(id);
        }
    }));
  };
  
  const handleBulkDelete = () => {
    const { subjects: selSubjects, lessons: selLessons, questions: selQuestions } = selection;
    if (selSubjects.length === 0 && selLessons.length === 0 && selQuestions.length === 0) {
      return;
    }
    
    const message = (
      <div>
        <p>Bạn có chắc chắn muốn xóa vĩnh viễn các mục đã chọn không?</p>
        <ul className="list-disc list-inside text-left text-sm mt-2 text-yellow-300">
            {selSubjects.length > 0 && <li>{selSubjects.length} môn học (bao gồm TẤT CẢ bài học và câu hỏi bên trong)</li>}
            {selLessons.length > 0 && <li>{selLessons.length} bài học (bao gồm TẤT CẢ câu hỏi bên trong)</li>}
            {selQuestions.length > 0 && <li>{selQuestions.length} câu hỏi</li>}
        </ul>
        <p className="mt-2 text-red-400 font-bold">Hành động này không thể hoàn tác.</p>
      </div>
    );
    
    requestConfirmation(
      'Xác nhận Xóa Hàng loạt',
      message,
      () => {
        deleteMultipleItems(selection);
        setSelection({ subjects: [], lessons: [], questions: [] });
        setSelectMode(false);
      }
    );
  };

  const handleMoveItems = (destinationId: string) => {
    moveMultipleItems(selection, destinationId);
    setIsMoveModalOpen(false);
    setSelectMode(false);
    setSelection({ subjects: [], lessons: [], questions: [] });
  };

  const handleExport = async () => {
    if (selection.questions.length === 0) {
        alert("Vui lòng chọn ít nhất một câu hỏi để xuất.");
        return;
    }
    setIsExporting(true);
    try {
        const questionsToExport = questions.filter(q => selection.questions.includes(q.id));
        await exportQuestionsToDocx(questionsToExport);
    } catch (error) {
        console.error("Failed to export questions to Word:", error);
        alert(`Đã xảy ra lỗi khi xuất file Word: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
    } finally {
        setIsExporting(false);
    }
  };

  const handleExportExam = async (exam: Exam) => {
      setExportingExamId(exam.id);
      try {
          const questionIds = exam.sections.flatMap(s => s.questionIds);
          const questionsToExport = questions.filter(q => questionIds.includes(q.id));
          if (questionsToExport.length === 0) {
              alert("Đề thi này không có câu hỏi nào để xuất.");
              return;
          }
          await exportQuestionsAsExamDocx(questionsToExport, exam);
      } catch (error) {
          console.error("Failed to export exam to Word:", error);
          alert(`Đã xảy ra lỗi khi xuất file Word: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
      } finally {
          setExportingExamId(null);
      }
  }

  const selectionCount = selection.subjects.length + selection.lessons.length + selection.questions.length;
  const canMove = (selection.lessons.length > 0 && selection.subjects.length === 0 && selection.questions.length === 0) ||
                  (selection.questions.length > 0 && selection.subjects.length === 0 && selection.lessons.length === 0);

  const renderQuestionRow = (q: Question, location?: {subjectName: string, lessonName: string}) => (
     <div key={q.id} className="p-2 bg-gray-700/50 hover:bg-gray-700 rounded text-sm">
        <div className="flex items-center gap-3">
          {selectMode && <input type="checkbox" className="mr-2 h-4 w-4 shrink-0" checked={selection.questions.includes(q.id)} onChange={() => handleToggleSelection('questions', q.id)}/>}
          <div className="flex-grow flex items-center gap-3 overflow-hidden">
            <QuestionTypeBadge type={q.type} />
            <p className="truncate" title={q.questionText}>
              <MathRenderer text={q.questionText} />
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0 ml-2">
            <span className={`px-1.5 py-0.5 text-xs font-bold rounded ${getDifficultyClass(q.difficulty)}`}>{q.difficulty}</span>
            {!selectMode && (
              <div className="flex items-center">
                  <button onClick={() => handleEditQuestion(q)} className="p-2 hover:bg-indigo-500/20 rounded-full text-indigo-400 hover:text-indigo-300">
                      <PencilIcon />
                  </button>
                  <button onClick={() => requestConfirmation('Xác nhận xóa', `Bạn có chắc muốn xóa câu hỏi: "${q.questionText.substring(0, 50)}..."`, () => deleteQuestion(q.id))} className="p-2 hover:bg-red-500/20 rounded-full text-red-400 hover:text-red-300">
                      <TrashIcon />
                  </button>
              </div>
            )}
          </div>
        </div>
        {location && <p className="text-xs text-gray-400 mt-1 pl-8">{location.subjectName} &gt; {location.lessonName}</p>}
     </div>
  );

  return (
    <div className="space-y-8">
      <div>
        <div className="flex justify-between items-center mb-4">
            <h2 className="text-3xl font-bold text-indigo-400">Luyện tập theo môn học & Bài học</h2>
            <button 
                onClick={() => {
                    setSelectMode(!selectMode);
                    setSelection({ subjects: [], lessons: [], questions: [] });
                }}
                className={`px-4 py-2 rounded-md font-semibold text-sm ${selectMode ? 'bg-red-600 hover:bg-red-700' : 'bg-gray-600 hover:bg-gray-500'}`}
            >
                {selectMode ? 'Hủy' : 'Chế độ chọn'}
            </button>
        </div>
        <div className="mb-4 relative">
            <input 
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Tìm kiếm câu hỏi theo nội dung..."
                className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-4 pl-10"
            />
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                <SearchIcon className="h-5 w-5 text-gray-400" />
            </div>
        </div>
        <div className="bg-gray-800 p-4 rounded-lg shadow-xl">
          {searchQuery.trim() ? (
            <div>
              <h3 className="font-semibold text-lg mb-2">Kết quả tìm kiếm cho "{searchQuery}"</h3>
              {searchedQuestions.length > 0 ? (
                  <div className="space-y-2">
                      {searchedQuestions.map((q) => renderQuestionRow(q, {subjectName: q.subjectName, lessonName: q.lessonName}))}
                  </div>
              ) : (
                  <p className="text-gray-400 text-center py-4">Không tìm thấy câu hỏi nào phù hợp.</p>
              )}
            </div>
          ) : subjects.length === 0 ? (
            <p className="text-gray-400">Chưa có môn học nào. Hãy vào mục "Nhập câu hỏi" để thêm.</p>
          ) : (
            <div className="space-y-2">
              {subjects.map(subject => {
                const subjectLessons = getLessonsBySubject(subject.id);
                const totalQuestions = totalQuestionsInSubject(subject.id);
                const isSubjectExpanded = expanded[subject.id];

                return (
                  <div key={subject.id} className="bg-gray-700/70 rounded-lg">
                    <div className="flex items-center p-3">
                      {selectMode && <input type="checkbox" className="mr-4 h-5 w-5 shrink-0" checked={selection.subjects.includes(subject.id)} onChange={() => handleToggleSelection('subjects', subject.id)} />}
                      <div className="flex-grow cursor-pointer" onClick={() => toggleExpand(subject.id)}>
                        <h3 className="font-semibold text-lg">{subject.name}</h3>
                        <p className="text-sm text-gray-400">{totalQuestions} câu hỏi / {subjectLessons.length} bài học</p>
                      </div>
                      {!selectMode && (
                        <div className="flex items-center gap-4">
                            <button onClick={(e) => { e.stopPropagation(); requestConfirmation('Xác nhận xóa môn học', `Bạn có chắc muốn xóa môn học "${subject.name}" và TẤT CẢ bài học, câu hỏi bên trong?`, () => deleteSubject(subject.id))}} className="p-2 hover:bg-red-500/20 rounded-full text-red-400 hover:text-red-300">
                            <TrashIcon />
                            </button>
                            <button disabled={totalQuestions === 0} onClick={(e) => {e.stopPropagation(); startPractice({type: 'subject', data: subject})}} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md disabled:bg-gray-500 disabled:cursor-not-allowed">
                            Luyện tập môn
                            </button>
                        </div>
                      )}
                      <button onClick={() => toggleExpand(subject.id)} className="p-2 ml-2">
                        <ChevronDownIcon className={`transform transition-transform ${isSubjectExpanded ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                    {isSubjectExpanded && (
                      <div className="pl-4 pr-2 pt-2 pb-2 border-t border-gray-600/50 space-y-2">
                        {subjectLessons.length > 0 ? subjectLessons.map(lesson => {
                          const lessonQuestions = getQuestionsByLesson(lesson.id);
                          const isLessonExpanded = expanded[lesson.id];
                          return (
                            <div key={lesson.id} className="bg-gray-600/50 rounded-md">
                               <div className="flex items-center p-2">
                                    {selectMode && <input type="checkbox" className="mr-3 h-4 w-4 shrink-0" checked={selection.lessons.includes(lesson.id)} onChange={() => handleToggleSelection('lessons', lesson.id)}/>}
                                    <div className="flex-grow cursor-pointer" onClick={() => toggleExpand(lesson.id)}>
                                        <h4 className="font-medium">{lesson.name}</h4>
                                        <p className="text-xs text-gray-400">{lessonQuestions.length} câu hỏi</p>
                                    </div>
                                    {!selectMode && (
                                        <div className="flex items-center gap-2">
                                            <button onClick={(e) => { e.stopPropagation(); requestConfirmation('Xác nhận xóa bài học', `Bạn có chắc muốn xóa bài học "${lesson.name}" và TẤT CẢ câu hỏi bên trong?`, () => deleteLesson(lesson.id))}} className="p-2 hover:bg-red-500/20 rounded-full text-red-400 hover:text-red-300 text-sm">
                                                <TrashIcon className="h-4 w-4"/>
                                            </button>
                                            <button disabled={lessonQuestions.length === 0} onClick={(e) => {e.stopPropagation(); startPractice({type: 'lesson', data: lesson, subjectName: subject.name})}} className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-1 px-3 rounded-md text-sm disabled:bg-gray-500 disabled:cursor-not-allowed">
                                                Bắt đầu
                                            </button>
                                        </div>
                                    )}
                                    <button onClick={() => toggleExpand(lesson.id)} className="p-2 ml-1">
                                      <ChevronDownIcon className={`transform transition-transform h-4 w-4 ${isLessonExpanded ? 'rotate-180' : ''}`} />
                                    </button>
                               </div>
                               {isLessonExpanded && (
                                   <div className="border-t border-gray-500/50">
                                     <div className="p-2 pl-4 space-y-1">
                                       {lessonQuestions.length > 0 ? lessonQuestions.map((q) => renderQuestionRow(q)) : <p className="text-xs text-gray-400 text-center py-2">Chưa có câu hỏi nào trong bài này.</p>}
                                     </div>
                                   </div>
                               )}
                            </div>
                          )
                        }) : <p className="text-sm text-gray-400 text-center py-4">Chưa có bài học nào trong môn này.</p>}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>

      <div>
        <h2 className="text-3xl font-bold mb-4 text-green-400">Danh sách đề thi</h2>
        <div className="bg-gray-800 p-4 rounded-lg shadow-xl">
          {exams.length === 0 ? (
            <p className="text-gray-400">Chưa có đề thi nào. Hãy vào mục "Tạo đề thi" để tạo đề mới.</p>
          ) : (
             <div className="space-y-2">
              {exams.map(exam => {
                const totalQuestions = exam.sections.reduce((sum, section) => sum + section.questionIds.length, 0);
                const totalPoints = (Object.values(exam.questionPoints || {}) as number[]).reduce((sum: number, p: number) => sum + p, 0);
                return (
                    <div key={exam.id} className="bg-gray-700 rounded-lg p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                       <div>
                          <h3 className="font-semibold text-lg flex items-center gap-2">
                            {exam.name}
                            {exam.password && <LockClosedIcon className="h-4 w-4 text-yellow-400" title="Đề thi có mật khẩu" />}
                          </h3>
                          <p className="text-sm text-gray-400">{totalQuestions} câu hỏi - {formatPoints(totalPoints)} điểm - {exam.timeLimitMinutes} phút</p>
                        </div>
                        <div className="flex items-center gap-2 self-end sm:self-center">
                            <button
                                onClick={() => handleExportExam(exam)}
                                disabled={exportingExamId === exam.id}
                                className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded-md text-sm flex items-center gap-2 disabled:bg-gray-500 disabled:cursor-wait"
                            >
                                {exportingExamId === exam.id ? 'Đang xuất...' : <><ExportIcon/> Xuất Word</>}
                            </button>
                            <button onClick={() => startExam(exam)} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-md">
                              Vào thi
                            </button>
                        </div>
                    </div>
                );
              })}
            </div>
          )}
        </div>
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

      {isMoveModalOpen && (
        <MoveItemsModal
            isOpen={isMoveModalOpen}
            onClose={() => setIsMoveModalOpen(false)}
            onMove={handleMoveItems}
            selection={selection}
            subjects={subjects}
            lessons={lessons}
        />
      )}

      {selectMode && selectionCount > 0 && (
          <div className="fixed bottom-4 left-1/2 -translate-x-1/2 bg-gray-700 shadow-lg rounded-lg p-3 flex items-center gap-4 z-40 border border-indigo-500">
              <span className="text-sm font-semibold">Đã chọn: <span className="text-indigo-400">{selectionCount}</span> mục</span>
              <button 
                onClick={handleExport}
                disabled={isExporting || selection.questions.length === 0}
                className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-4 rounded-md text-sm flex items-center gap-2 disabled:bg-gray-500 disabled:cursor-wait"
                title={selection.questions.length > 0 ? 'Xuất các câu hỏi đã chọn ra file Word' : 'Chỉ có thể xuất các câu hỏi'}
              >
                  {isExporting ? 'Đang xuất...' : <><ExportIcon/> Xuất ra Word</>}
              </button>
              <button 
                onClick={() => setIsMoveModalOpen(true)} 
                disabled={!canMove}
                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md text-sm flex items-center gap-2 disabled:bg-gray-500 disabled:cursor-not-allowed"
                title={canMove ? 'Di chuyển các mục đã chọn' : 'Chỉ có thể di chuyển bài học hoặc câu hỏi (không thể di chuyển cả hai cùng lúc hoặc di chuyển môn học)'}
              >
                  <MoveIcon className="h-4 w-4"/>
                  Di chuyển
              </button>
              <button onClick={handleBulkDelete} className="bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded-md text-sm flex items-center gap-2">
                  <TrashIcon className="h-4 w-4"/>
                  Xóa
              </button>
          </div>
      )}
    </div>
  );
};
function formatPoints (points: number) {
    if (typeof points !== 'number') return '0';
    const fixedString = points.toFixed(8);
    return fixedString.includes('.') ? fixedString.replace(/\.?0+$/, '') : fixedString;
};
export default PracticeView;