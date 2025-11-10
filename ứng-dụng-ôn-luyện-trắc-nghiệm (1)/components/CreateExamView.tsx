

import React, { useState, useMemo, useRef, useEffect } from 'react';
import { produce } from 'immer';
import { Subject, Question, Exam, View, Lesson, QuestionType, ExamSection, Answer, MultipleChoiceQuestion, MultipleSelectQuestion, TrueFalseQuestion, FillInBlankQuestion } from '../types';
import { PlusIcon, SparklesIcon, TrashIcon, SearchIcon } from './Icons';
import { GoogleGenAI, Type } from "@google/genai";
import MathInput from './MathInput';
import FormulaPaletteModal from './FormulaPaletteModal';
import MathRenderer from './MathRenderer';

interface CreateExamViewProps {
  subjects: Subject[];
  lessons: Lesson[];
  questions: Question[];
  addExam: (exam: Omit<Exam, 'id'>) => void;
  setView: (view: View) => void;
  addQuestion: (question: Omit<Question, 'id'>) => Question;
  addLesson: (name: string, subjectId: string) => Lesson | null;
  addBulkQuestions: (questions: Omit<Question, 'id'>[]) => Question[];
}

interface AiMatrixEntry {
  context: string;
  counts: Partial<Record<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao', number>>;
}
// FIX: Extracted creation mode into a named type to prevent potential parser errors.
type CreationMode = 'manual' | 'auto' | 'ai' | 'sections';
const difficultyLevels: Array<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao'> = ['Nhận biết', 'Thông hiểu', 'Vận dụng', 'Vận dụng cao'];
const questionTypesForAuto: QuestionType[] = ['multiple_choice', 'multiple_select', 'true_false', 'true_false_multi', 'fill_in_blank', 'matching'];
const questionTypesForAi: QuestionType[] = ['multiple_choice', 'multiple_select', 'true_false', 'fill_in_blank'];

const questionTypeTranslations: Record<QuestionType, string> = {
  multiple_choice: 'Trắc nghiệm (1 đáp án)',
  multiple_select: 'Trắc nghiệm (Nhiều đáp án)',
  true_false: 'Đúng/Sai',
  true_false_multi: 'Đúng/Sai (Nhiều mệnh đề)',
  matching: 'Nối cột',
  fill_in_blank: 'Điền vào chỗ trống',
  reading_comprehension: 'Đọc hiểu',
};


const CreateExamView: React.FC<CreateExamViewProps> = ({ subjects, lessons, questions, addExam, setView, addQuestion, addLesson, addBulkQuestions }) => {
  const [creationMode, setCreationMode] = useState<CreationMode>('manual');
  
  const [examName, setExamName] = useState('');
  const [timeLimit, setTimeLimit] = useState(60);
  const [password, setPassword] = useState('');
  
  // State for Manual Mode
  const [manualFilterLessons, setManualFilterLessons] = useState<string[]>([]);
  const [manualSearchQuery, setManualSearchQuery] = useState('');
  
  // State for Auto Mode
  const [autoSubMode, setAutoSubMode] = useState<'pool' | 'by_lesson'>('pool');
  const [autoSourceLessons, setAutoSourceLessons] = useState<string[]>([]);
  const [autoMatrix, setAutoMatrix] = useState<Record<string, Partial<Record<'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao', number>>>>({});
  const [autoByLessonMatrix, setAutoByLessonMatrix] = useState<Record<string, Partial<Record<Question['difficulty'], number>>>>({});
  
  // State for AI Mode
  const [aiExamSourceLesson, setAiExamSourceLesson] = useState<string>('');
  const [aiExamContext, setAiExamContext] = useState('');
  const [aiExamMatrix, setAiExamMatrix] = useState<Record<string, Partial<Record<Question['difficulty'], number>>>>({});
  const [isAiExamGenerating, setIsAiExamGenerating] = useState(false);

  const [selectedQuestionIds, setSelectedQuestionIds] = useState<Record<string, boolean>>({});
  const [questionPoints, setQuestionPoints] = useState<Record<string, number>>({});
  
  // State for new Sections Mode
  const [sections, setSections] = useState<ExamSection[]>([]);
  const [isPickerModalOpen, setIsPickerModalOpen] = useState(false);
  const [isAddQuestionModalOpen, setIsAddQuestionModalOpen] = useState(false);
  const [pickerTargetSectionId, setPickerTargetSectionId] = useState<string | null>(null);

  // State for Section AI Generator Modal
  const [isAiSectionModalOpen, setIsAiSectionModalOpen] = useState(false);
  const [aiSectionTargetId, setAiSectionTargetId] = useState<string | null>(null);


  const availableManualQuestions = useMemo(() => {
    let questionsToFilter = questions;
    if (manualFilterLessons.length > 0) {
        questionsToFilter = questions.filter(q => manualFilterLessons.includes(q.lessonId));
    }
    if (!manualSearchQuery.trim()) {
        return questionsToFilter;
    }
    const lowercasedQuery = manualSearchQuery.toLowerCase();
    return questionsToFilter.filter(q => q.questionText.toLowerCase().includes(lowercasedQuery));
  }, [manualFilterLessons, questions, manualSearchQuery]);
  
  const handleQuickAddQuestion = (questionData: Omit<Question, 'id'>) => {
    if (!pickerTargetSectionId) return;
    const newQuestion = addQuestion(questionData);
    if (newQuestion) {
        setSections(produce(draft => {
            const section = draft.find(s => s.id === pickerTargetSectionId);
            if (section) {
                section.questionIds.push(newQuestion.id);
            }
        }));
        setIsAddQuestionModalOpen(false);
    }
  };

  const handleModeChange = (mode: CreationMode) => {
    setCreationMode(mode);
    setSelectedQuestionIds({});
    setQuestionPoints({});
    setSections([]);
    setAutoSourceLessons([]);
    setAutoMatrix({});
    setAutoByLessonMatrix({});
    setPassword('');
  };
  
  const formatPoints = (points: number | undefined) => {
    if (typeof points !== 'number') return '0';
    // Use high precision and then remove unnecessary trailing zeros and decimal point.
    const fixedString = points.toFixed(8);
    return fixedString.includes('.') ? fixedString.replace(/\.?0+$/, '') : fixedString;
  };

  const handlePointChange = (questionId: string, points: string) => {
    const numericPoints = parseFloat(points);
    if (!isNaN(numericPoints) && numericPoints >= 0) {
      setQuestionPoints(prev => ({...prev, [questionId]: numericPoints}));
    } else if (points === '') {
       setQuestionPoints(prev => ({...prev, [questionId]: 0}));
    }
  };

  const handleDistributePoints = () => {
      const selectedIds = Object.keys(selectedQuestionIds).filter(id => selectedQuestionIds[id]);
      if(selectedIds.length === 0) return;
      const pointsPerQuestion = 10 / selectedIds.length;
      const newPoints: Record<string, number> = {};
      selectedIds.forEach(id => {
          newPoints[id] = pointsPerQuestion;
      });
      setQuestionPoints(newPoints);
  }

  useEffect(() => {
    if (creationMode !== 'sections') return;

    const newPoints: Record<string, number> = {};
    const questionMap = new Map(questions.map(q => [q.id, q]));

    sections.forEach(section => {
      const sectionTotalPoints = section.totalPoints;
      if (typeof sectionTotalPoints === 'number' && section.questionIds.length > 0) {
        const pointsPerQuestion = sectionTotalPoints / section.questionIds.length;
        section.questionIds.forEach(id => {
          newPoints[id] = pointsPerQuestion;
        });
      } else {
        section.questionIds.forEach(id => {
          const q = questionMap.get(id);
          // FIX: The compiler incorrectly infers `q` as `unknown`. Casting to `Question` allows safe access to its properties.
          newPoints[id] = (q as Question)?.points ?? 1;
        });
      }
    });
    setQuestionPoints(newPoints);
  }, [sections, creationMode, questions]);

  const handleQuestionToggle = (questionId: string) => {
    const newSelected = produce(selectedQuestionIds, draft => {
        draft[questionId] = !draft[questionId];
    });
    setSelectedQuestionIds(newSelected);

    if (newSelected[questionId]) {
        const q = questions.find(q => q.id === questionId);
        if (q) setQuestionPoints(prev => ({...prev, [questionId]: q.points}));
    } else {
        const newPoints = {...questionPoints};
        delete newPoints[questionId];
        setQuestionPoints(newPoints);
    }
  };
  
  // --- Section Mode handlers ---
  const handleAddSection = () => {
    setSections(produce(draft => {
        draft.push({
            id: `section_${Date.now()}`,
            title: `Phần ${draft.length + 1}`,
            description: '',
            questionIds: [],
            totalPoints: undefined,
        });
    }));
  };

  const handleUpdateSection = (sectionId: string, field: 'title' | 'description' | 'totalPoints', value: string | number) => {
    setSections(produce(draft => {
        const section = draft.find(s => s.id === sectionId);
        if (section) {
            if (field === 'totalPoints') {
                const numValue = Number(value);
                section.totalPoints = isNaN(numValue) || numValue < 0 ? undefined : numValue;
            } else {
                section[field as 'title' | 'description'] = value as string;
            }
        }
    }));
  };

  const handleRemoveSection = (sectionId: string) => {
    if (window.confirm('Bạn có chắc muốn xóa phần này và tất cả câu hỏi trong đó không?')) {
        setSections(produce(draft => draft.filter(s => s.id !== sectionId)));
    }
  };
  
  const handleAddQuestionsToSection = (selectedIds: string[]) => {
    setSections(produce(draft => {
        const section = draft.find(s => s.id === pickerTargetSectionId);
        if (section) {
            selectedIds.forEach(id => {
                if (!section.questionIds.includes(id)) {
                    section.questionIds.push(id);
                }
            });
        }
    }));
    setIsPickerModalOpen(false);
  };
  
  const handleRemoveQuestionFromSection = (sectionId: string, questionId: string) => {
    setSections(produce(draft => {
        const section = draft.find(s => s.id === sectionId);
        if (section) {
            section.questionIds = section.questionIds.filter(id => id !== questionId);
        }
    }));
  };

  const getSectionAiSchema = () => {
    return {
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
                        type: { type: Type.STRING, enum: questionTypesForAi },
                        answers: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Dùng cho 'multiple_choice' và 'multiple_select'." },
                        correctAnswerIndex: { type: Type.INTEGER, description: "Dùng cho 'multiple_choice'." },
                        correctAnswerIndices: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: "Dùng cho 'multiple_select'." },
                        correctAnswer: { type: Type.BOOLEAN, description: "Dùng cho 'true_false'." },
                        correctAnswers: { type: Type.ARRAY, items: { type: Type.STRING }, description: "Dùng cho 'fill_in_blank', chứa các đáp án đúng có thể." },
                    },
                    required: ['questionText', 'explanation', 'difficulty', 'type']
                }
            }
        }
    };
  };

  const handleGenerateAiForSection = async (config: {
    lessonId: string;
    context: string;
    matrix: Record<string, Partial<Record<Question['difficulty'], number>>>;
  }) => {
      const { lessonId, context, matrix } = config;
      if (!aiSectionTargetId) return;

      setIsAiExamGenerating(true);
      try {
        const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
        const questionRequests: string[] = [];
        Object.entries(matrix).forEach(([type, difficulties]) => {
            Object.entries(difficulties).forEach(([difficulty, count]) => {
                if (count && count > 0) {
                    questionRequests.push(`${count} câu hỏi loại '${questionTypeTranslations[type as QuestionType]}' mức độ '${difficulty}'`);
                }
            });
        });
        
        if (questionRequests.length === 0) {
            throw new Error("Vui lòng nhập số lượng câu hỏi cần tạo.");
        }

        const prompt = `Dựa vào nội dung sau đây:\n\n---\n${context}\n---\n\nHãy tạo chính xác các câu hỏi sau: ${questionRequests.join(', ')}. Mỗi câu hỏi phải có lời giải thích. Với loại 'fill_in_blank', câu hỏi phải chứa '[____]'. Với loại 'multiple_choice' và 'multiple_select', phải có 4 đáp án. Trả về kết quả dưới dạng JSON theo schema đã cho.`;

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: { parts: [{ text: prompt }] },
            config: {
                responseMimeType: 'application/json',
                responseSchema: getSectionAiSchema(),
            }
        });

        const result = JSON.parse(response.text.trim());
        if (!result.questions || !Array.isArray(result.questions)) {
            throw new Error("AI không trả về dữ liệu câu hỏi hợp lệ.");
        }

        const questionsToCreate: Omit<Question, 'id'>[] = result.questions.map((q: any) => {
            const baseQuestion: any = {
                lessonId,
                questionText: q.questionText,
                explanation: q.explanation || '',
                difficulty: q.difficulty,
                points: 1, // Default points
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

        const newQuestions = addBulkQuestions(questionsToCreate);
        const newQuestionIds = newQuestions.map(q => q.id);

        setSections(produce(draft => {
            const section = draft.find(s => s.id === aiSectionTargetId);
            if (section) {
                section.questionIds.push(...newQuestionIds);
            }
        }));

        setIsAiSectionModalOpen(false);
      } catch (error) {
          console.error("Lỗi tạo câu hỏi AI cho phần:", error);
          alert(`Đã xảy ra lỗi: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
      } finally {
          setIsAiExamGenerating(false);
      }
  };
  
  const finalQuestionIds = useMemo(() => {
    if (creationMode === 'sections') {
      return sections.flatMap(s => s.questionIds);
    }
    return Object.keys(selectedQuestionIds).filter(id => selectedQuestionIds[id]);
  }, [creationMode, sections, selectedQuestionIds]);


  const handleCreateExam = (e: React.FormEvent) => {
    e.preventDefault();
    if (!examName || timeLimit <= 0 || finalQuestionIds.length === 0) {
      alert("Vui lòng điền tên, thời gian và chọn ít nhất một câu hỏi.");
      return;
    }
    
    const finalQuestionPoints = finalQuestionIds.reduce((acc, id) => {
        acc[id] = questionPoints[id] ?? 1;
        return acc;
    }, {} as Record<string, number>);

    let examSections: ExamSection[];
    if (creationMode === 'sections') {
        examSections = sections
          .filter(s => s.questionIds.length > 0)
          .map(({id, title, description, questionIds, totalPoints}) => ({id, title, description, questionIds, totalPoints}));
    } else {
        examSections = [{
            id: 'default-section',
            title: 'Phần 1',
            description: '',
            questionIds: finalQuestionIds
        }];
    }

    const examData: Omit<Exam, 'id'> = {
      name: examName,
      sections: examSections,
      questionPoints: finalQuestionPoints,
      timeLimitMinutes: timeLimit,
    };

    if (password.trim()) {
        examData.password = password.trim();
    }

    addExam(examData);

    alert("Tạo đề thi thành công!");
    setView('practice');
  };
  
  const selectedQuestionsForDisplay = useMemo(() => {
    const questionMap = new Map(questions.map(q => [q.id, q]));
    return finalQuestionIds.map(id => questionMap.get(id)).filter(Boolean) as Question[];
  }, [finalQuestionIds, questions]);

  const totalPoints = useMemo(() => {
    if (creationMode !== 'sections') {
      return Object.values(questionPoints).reduce((sum: number, p: number) => sum + p, 0);
    }
    
    const questionMap = new Map(questions.map(q => [q.id, q]));
    
    return sections.reduce((totalSum: number, section: ExamSection) => {
        if (typeof section.totalPoints === 'number') {
            return totalSum + section.totalPoints;
        }
        
        const sectionQuestionPoints = section.questionIds.reduce((sectionSum: number, qId: string) => {
            const question = questionMap.get(qId);
            return sectionSum + ((question as Question)?.points ?? 0);
        }, 0);
        return totalSum + sectionQuestionPoints;
    }, 0);

  }, [creationMode, sections, questions, questionPoints]);
  
  const questionsInExam = useMemo(() => new Set(sections.flatMap(s => s.questionIds)), [sections]);

  // --- Auto Generation Logic ---
  const availableAutoQuestionsCount = useMemo(() => {
    if (autoSourceLessons.length === 0) return {};
    const sourceQuestions = questions.filter(q => autoSourceLessons.includes(q.lessonId));
    const counts = {} as Record<string, Partial<Record<Question['difficulty'], number>>>;

    sourceQuestions.forEach(q => {
        if (!counts[q.type]) {
            counts[q.type] = {};
        }
        if (!counts[q.type][q.difficulty]) {
            counts[q.type][q.difficulty] = 0;
        }
        counts[q.type][q.difficulty]!++;
    });
    return counts;
  }, [autoSourceLessons, questions]);

  const availableAutoByLessonCounts = useMemo(() => {
    if (autoSourceLessons.length === 0) return {};
    const counts: Record<string, Partial<Record<Question['difficulty'], number>>> = {};

    autoSourceLessons.forEach(lessonId => {
        counts[lessonId] = {};
        const lessonQuestions = questions.filter(q => q.lessonId === lessonId);
        difficultyLevels.forEach(level => {
            counts[lessonId][level] = 0;
        });
        lessonQuestions.forEach(q => {
            if (counts[lessonId][q.difficulty] !== undefined) {
               counts[lessonId][q.difficulty]!++;
            }
        });
    });

    return counts;
  }, [autoSourceLessons, questions]);


  const handleAutoMatrixChange = (type: QuestionType, difficulty: Question['difficulty'], value: string) => {
    const count = parseInt(value, 10);
    const max = availableAutoQuestionsCount[type]?.[difficulty] || 0;

    setAutoMatrix(produce(draft => {
        if (!draft[type]) {
            draft[type] = {};
        }
        if (Number.isInteger(count) && count > 0) {
            draft[type][difficulty] = Math.min(count, max);
        } else {
            delete draft[type][difficulty];
        }
    }));
  };

  const handleAutoByLessonMatrixChange = (lessonId: string, difficulty: Question['difficulty'], value: string) => {
    const count = parseInt(value, 10);
    const max = availableAutoByLessonCounts[lessonId]?.[difficulty] || 0;

    setAutoByLessonMatrix(produce(draft => {
        if (!draft[lessonId]) {
            draft[lessonId] = {};
        }
        if (Number.isInteger(count) && count > 0) {
            draft[lessonId][difficulty] = Math.min(count, max);
        } else {
            delete draft[lessonId][difficulty];
        }
    }));
  };


  const handleGenerateAuto = () => {
    if (autoSourceLessons.length === 0) {
        alert('Vui lòng chọn ít nhất một bài học làm nguồn câu hỏi.');
        return;
    }

    const sourceQuestions = questions.filter(q => autoSourceLessons.includes(q.lessonId));
    const newSelectedIds: Record<string, boolean> = {};
    const warnings: string[] = [];

    if (autoSubMode === 'pool') {
        // --- Logic for 'pool' mode ---
        const questionPool = new Map<string, Question[]>();
        sourceQuestions.forEach(q => {
            const key = `${q.type}-${q.difficulty}`;
            if (!questionPool.has(key)) {
                questionPool.set(key, []);
            }
            questionPool.get(key)!.push(q);
        });

        Object.entries(autoMatrix).forEach(([type, difficulties]) => {
            Object.entries(difficulties).forEach(([difficulty, count]) => {
                if (!count || count <= 0) return;
                const key = `${type}-${difficulty}`;
                const available = questionPool.get(key) || [];
                let numToTake = count;
                if (available.length < count) {
                    warnings.push(`- Không đủ câu hỏi '${questionTypeTranslations[type as QuestionType]}' mức độ '${difficulty}'. Chỉ lấy ${available.length} câu (yêu cầu ${count}).`);
                    numToTake = available.length;
                }
                const shuffled = [...available].sort(() => 0.5 - Math.random());
                for (let i = 0; i < numToTake; i++) {
                    newSelectedIds[shuffled[i].id] = true;
                }
            });
        });
    } else {
        // --- Logic for 'by_lesson' mode ---
        const questionPool = new Map<string, Question[]>();
        sourceQuestions.forEach(q => {
            const key = `${q.lessonId}-${q.difficulty}`;
            if (!questionPool.has(key)) {
                questionPool.set(key, []);
            }
            questionPool.get(key)!.push(q);
        });

        Object.entries(autoByLessonMatrix).forEach(([lessonId, difficulties]) => {
            const lessonName = lessons.find(l => l.id === lessonId)?.name || 'Không xác định';
            Object.entries(difficulties).forEach(([difficulty, count]) => {
                if (!count || count <= 0) return;
                const key = `${lessonId}-${difficulty}`;
                const available = questionPool.get(key) || [];
                let numToTake = count;
                if (available.length < count) {
                    warnings.push(`- Bài "${lessonName}": Không đủ câu hỏi mức độ '${difficulty}'. Chỉ lấy ${available.length} câu (yêu cầu ${count}).`);
                    numToTake = available.length;
                }
                const shuffled = [...available].sort(() => 0.5 - Math.random());
                for (let i = 0; i < numToTake; i++) {
                    newSelectedIds[shuffled[i].id] = true;
                }
            });
        });
    }

    if (warnings.length > 0) {
        alert(`Một vài cảnh báo khi tạo đề:\n\n${warnings.join('\n')}`);
    }
    if (Object.keys(newSelectedIds).length === 0) {
        alert('Không có câu hỏi nào được chọn. Vui lòng kiểm tra lại ma trận yêu cầu.');
        return;
    }

    setSelectedQuestionIds(newSelectedIds);
    
    const newPoints: Record<string, number> = {};
    Object.keys(newSelectedIds).forEach(id => {
        const q = questions.find(q => q.id === id);
        if (q) newPoints[id] = q.points;
    });
    setQuestionPoints(newPoints);
    
    alert(`Đã tự động chọn ${Object.keys(newSelectedIds).length} câu hỏi. Vui lòng xem lại ở danh sách bên dưới và phân phối lại điểm nếu cần.`);
  };

  const handleAiExamMatrixChange = (type: QuestionType, difficulty: Question['difficulty'], value: string) => {
    const count = parseInt(value, 10);
    setAiExamMatrix(produce(draft => {
        if (!draft[type]) {
            draft[type] = {};
        }
        if (Number.isInteger(count) && count > 0) {
            draft[type][difficulty] = count;
        } else {
            delete draft[type][difficulty];
        }
    }));
  };

  const handleGenerateAiExam = async () => {
    if (!aiExamSourceLesson) {
      alert('Vui lòng chọn một bài học để AI tạo và lưu câu hỏi.');
      return;
    }
    if (!aiExamContext.trim()) {
      alert('Vui lòng nhập nội dung hoặc ngữ cảnh cho AI.');
      return;
    }
    
    const questionRequests: string[] = [];
    Object.entries(aiExamMatrix).forEach(([type, difficulties]) => {
      Object.entries(difficulties).forEach(([difficulty, count]) => {
        if (count && count > 0) {
          questionRequests.push(`${count} câu hỏi loại '${questionTypeTranslations[type as QuestionType]}' mức độ '${difficulty}'`);
        }
      });
    });

    if (questionRequests.length === 0) {
      alert('Vui lòng nhập số lượng câu hỏi cần tạo trong ma trận.');
      return;
    }

    setIsAiExamGenerating(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const prompt = `Dựa vào nội dung sau đây:\n\n---\n${aiExamContext}\n---\n\nHãy tạo chính xác các câu hỏi sau: ${questionRequests.join(', ')}. Mỗi câu hỏi phải có lời giải thích. Với loại 'fill_in_blank', câu hỏi phải chứa '[____]'. Với loại 'multiple_choice' và 'multiple_select', phải có 4 đáp án. Trả về kết quả dưới dạng JSON theo schema đã cho.`;

      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: { parts: [{ text: prompt }] },
        config: {
          responseMimeType: 'application/json',
          responseSchema: getSectionAiSchema(), // Reusing the same detailed schema
        }
      });

      const result = JSON.parse(response.text.trim());
      if (!result.questions || !Array.isArray(result.questions)) {
        throw new Error("AI không trả về dữ liệu câu hỏi hợp lệ.");
      }

      const questionsToCreate: Omit<Question, 'id'>[] = result.questions.map((q: any) => {
        const baseQuestion: any = {
          lessonId: aiExamSourceLesson,
          questionText: q.questionText,
          explanation: q.explanation || '',
          difficulty: q.difficulty,
          points: 1,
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

      const newQuestions = addBulkQuestions(questionsToCreate);
      const newQuestionIds = newQuestions.map(q => q.id);

      const newSelected: Record<string, boolean> = {};
      const newPoints: Record<string, number> = {};
      newQuestions.forEach(q => {
        newSelected[q.id] = true;
        newPoints[q.id] = q.points;
      });
      setSelectedQuestionIds(newSelected);
      setQuestionPoints(newPoints);
      
      alert(`AI đã tạo và chọn thành công ${newQuestions.length} câu hỏi.`);

    } catch (error) {
      console.error("Lỗi khi tạo đề bằng AI:", error);
      alert(`Đã xảy ra lỗi: ${error instanceof Error ? error.message : 'Lỗi không xác định'}`);
    } finally {
      setIsAiExamGenerating(false);
    }
  };

  const renderCreationModeOptions = () => {
    switch(creationMode) {
      case 'manual':
        return (
          <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="bg-gray-900/50 p-4 rounded-md">
                  <label className="block text-sm font-medium text-gray-300">Lọc câu hỏi theo bài học</label>
                  <div className="mt-2 space-y-2 max-h-60 overflow-y-auto p-2 border border-gray-700 rounded-md">
                    {subjects.map(subject => (
                      <div key={subject.id} className="bg-gray-700/50 p-2 rounded">
                        <p className="font-semibold">{subject.name}</p>
                        <div className="pl-4 pt-2 space-y-1">
                          {lessons.filter(l => l.subjectId === subject.id).map(lesson => (
                            <label key={lesson.id} className="flex items-center space-x-2 text-sm">
                              <input type="checkbox" checked={manualFilterLessons.includes(lesson.id)} onChange={() => setManualFilterLessons(p => p.includes(lesson.id) ? p.filter(id => id !== lesson.id) : [...p, lesson.id])} className="h-4 w-4 rounded border-gray-500 text-indigo-600 focus:ring-indigo-500"/>
                              <span>{lesson.name}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="bg-gray-900/50 p-4 rounded-md flex flex-col">
                    <h3 className="text-sm font-medium text-gray-300">Chọn câu hỏi</h3>
                    <div className="mt-2 mb-2 relative">
                        <input 
                            type="text"
                            value={manualSearchQuery}
                            onChange={e => setManualSearchQuery(e.target.value)}
                            placeholder="Tìm trong danh sách..."
                            className="w-full bg-gray-800 border border-gray-600 rounded-md py-1.5 px-3 pl-8 text-sm"
                        />
                        <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none">
                            <SearchIcon className="h-4 w-4 text-gray-400" />
                        </div>
                    </div>
                    <div className="mt-2 space-y-2 flex-grow overflow-y-auto p-2 border border-gray-700 rounded-md">
                        {availableManualQuestions.length > 0 ? availableManualQuestions.map((q) => (
                            <label key={q.id} className="flex items-start space-x-2 text-sm p-1 hover:bg-gray-700/50 rounded cursor-pointer"><input type="checkbox" checked={!!selectedQuestionIds[q.id]} onChange={() => handleQuestionToggle(q.id)} className="mt-1 h-4 w-4 rounded border-gray-500 text-indigo-600 focus:ring-indigo-500"/>
                              <span className="flex-grow"><MathRenderer text={q.questionText} /></span>
                            </label>
                        )) : (
                           <p className="text-center text-xs text-gray-500 py-4">Không có câu hỏi nào phù hợp.</p>
                        )}
                    </div>
                </div>
              </div>
          </div>
        );
      case 'auto': 
        return (
            <div className="space-y-8">
                <div className="bg-gray-900/50 p-6 rounded-xl border border-gray-700 space-y-6">
                    
                    <div className="flex flex-col items-center">
                        <h3 className="text-xl font-bold text-indigo-400 mb-4 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">1</span>
                            Chọn chế độ
                        </h3>
                        <div className="flex justify-center gap-2 p-1 bg-gray-800 rounded-lg w-full max-w-lg">
                            <button type="button" onClick={() => setAutoSubMode('pool')} className={`w-full py-2 px-4 rounded-md text-sm font-medium transition-colors ${autoSubMode === 'pool' ? 'bg-indigo-600 text-white shadow' : 'text-gray-300 hover:bg-gray-700/50'}`}>
                                Tổng hợp từ các bài đã chọn
                            </button>
                            <button type="button" onClick={() => setAutoSubMode('by_lesson')} className={`w-full py-2 px-4 rounded-md text-sm font-medium transition-colors ${autoSubMode === 'by_lesson' ? 'bg-indigo-600 text-white shadow' : 'text-gray-300 hover:bg-gray-700/50'}`}>
                                Theo từng bài học
                            </button>
                        </div>
                    </div>
                    
                    <div className="space-y-4">
                        <h3 className="text-xl font-bold text-indigo-400 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">2</span>
                            Chọn nguồn câu hỏi
                        </h3>
                        <div className="bg-gray-800 p-4 rounded-md max-h-64 overflow-y-auto border border-gray-700">
                            {subjects.map(subject => (
                                <div key={subject.id} className="bg-gray-700/50 p-2 rounded mb-2">
                                    <p className="font-semibold">{subject.name}</p>
                                    <div className="pl-4 pt-2 space-y-1">
                                    {lessons.filter(l => l.subjectId === subject.id).map(lesson => (
                                        <label key={lesson.id} className="flex items-center space-x-2 text-sm cursor-pointer">
                                        <input type="checkbox" checked={autoSourceLessons.includes(lesson.id)} onChange={() => setAutoSourceLessons(p => p.includes(lesson.id) ? p.filter(id => id !== lesson.id) : [...p, lesson.id])} className="h-4 w-4 rounded border-gray-500 text-indigo-600 focus:ring-indigo-500"/>
                                        <span>{lesson.name}</span>
                                        </label>
                                    ))}
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                    
                    <div className="space-y-4">
                        <h3 className="text-xl font-bold text-indigo-400 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">3</span>
                            Thiết lập số lượng
                        </h3>
                        
                        {autoSubMode === 'pool' && (
                            <div className="overflow-x-auto bg-gray-800 p-2 rounded-md border border-gray-700 max-h-80">
                                <table className="w-full text-sm text-left min-w-[600px]">
                                    <thead className="sticky top-0 bg-gray-700 z-10">
                                        <tr>
                                            <th className="p-3 font-semibold">Loại câu hỏi</th>
                                            {difficultyLevels.map(level => <th key={level} className="p-3 text-center font-semibold">{level}</th>)}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-700">
                                        {questionTypesForAuto.map(type => (
                                            <tr key={type} className="hover:bg-gray-700/50">
                                                <td className="p-2 font-medium">{questionTypeTranslations[type]}</td>
                                                {difficultyLevels.map(level => {
                                                    const availableCount = availableAutoQuestionsCount[type]?.[level] || 0;
                                                    return (
                                                        <td key={level} className="p-1">
                                                            <div className="relative">
                                                                <input
                                                                    type="number"
                                                                    min="0"
                                                                    max={availableCount}
                                                                    value={autoMatrix[type]?.[level] || ''}
                                                                    onChange={e => handleAutoMatrixChange(type, level, e.target.value)}
                                                                    className="w-full bg-gray-600 border border-gray-500 rounded-md py-1 px-2 text-center disabled:opacity-50 disabled:cursor-not-allowed"
                                                                    placeholder="0"
                                                                    disabled={availableCount === 0}
                                                                />
                                                                <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">
                                                                    / {availableCount}
                                                                </span>
                                                            </div>
                                                        </td>
                                                    );
                                                })}
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        
                        {autoSubMode === 'by_lesson' && (
                            <div className="overflow-x-auto bg-gray-800 p-2 rounded-md border border-gray-700 max-h-80">
                                <table className="w-full text-sm text-left min-w-[600px]">
                                    <thead className="sticky top-0 bg-gray-700 z-10">
                                        <tr>
                                            <th className="p-3 font-semibold">Bài học</th>
                                            {difficultyLevels.map(level => <th key={level} className="p-3 text-center font-semibold">{level}</th>)}
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-gray-700">
                                        {autoSourceLessons.length === 0 ? (
                                            <tr><td colSpan={5} className="text-center p-4 text-gray-400">Vui lòng chọn ít nhất một bài học ở bước 2.</td></tr>
                                        ) : autoSourceLessons.map(lessonId => {
                                            const lesson = lessons.find(l => l.id === lessonId);
                                            if (!lesson) return null;
                                            return (
                                                <tr key={lessonId} className="hover:bg-gray-700/50">
                                                    <td className="p-2 font-medium">{lesson.name}</td>
                                                    {difficultyLevels.map(level => {
                                                        const availableCount = availableAutoByLessonCounts[lessonId]?.[level] || 0;
                                                        return (
                                                            <td key={level} className="p-1">
                                                                <div className="relative">
                                                                    <input
                                                                        type="number"
                                                                        min="0"
                                                                        max={availableCount}
                                                                        value={autoByLessonMatrix[lessonId]?.[level] || ''}
                                                                        onChange={e => handleAutoByLessonMatrixChange(lessonId, level, e.target.value)}
                                                                        className="w-full bg-gray-600 border border-gray-500 rounded-md py-1 px-2 text-center disabled:opacity-50 disabled:cursor-not-allowed"
                                                                        placeholder="0"
                                                                        disabled={availableCount === 0}
                                                                    />
                                                                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400 pointer-events-none">
                                                                        / {availableCount}
                                                                    </span>
                                                                </div>
                                                            </td>
                                                        );
                                                    })}
                                                </tr>
                                            )
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
                <div className="pt-6 border-t border-gray-700">
                    <button type="button" onClick={handleGenerateAuto} className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-3 px-4 rounded-md transition-colors duration-300 text-base flex items-center justify-center gap-2">
                        <SparklesIcon /> Lấy câu hỏi ngẫu nhiên
                    </button>
                </div>
            </div>
        );
      case 'ai': 
        return (
            <div className="space-y-8">
                <div className="bg-gray-900/50 p-6 rounded-xl border border-gray-700 space-y-6">
                    <div className="space-y-4">
                        <h3 className="text-xl font-bold text-indigo-400 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">1</span>
                            Nguồn kiến thức
                        </h3>
                        <p className="text-sm text-gray-400">Chọn một bài học để AI lưu câu hỏi mới vào, sau đó cung cấp nội dung để AI dựa vào đó tạo câu hỏi.</p>
                        <select 
                            value={aiExamSourceLesson} 
                            onChange={e => setAiExamSourceLesson(e.target.value)} 
                            className="w-full bg-gray-700 p-2 rounded-md border border-gray-600"
                        >
                            <option value="">-- Chọn bài học để lưu câu hỏi --</option>
                            {subjects.map(subject => (
                                <optgroup key={subject.id} label={subject.name}>
                                    {lessons.filter(l => l.subjectId === subject.id).map(lesson => (
                                        <option key={lesson.id} value={lesson.id}>{lesson.name}</option>
                                    ))}
                                </optgroup>
                            ))}
                        </select>
                        <textarea
                            value={aiExamContext}
                            onChange={e => setAiExamContext(e.target.value)}
                            rows={8}
                            placeholder="Dán nội dung, kiến thức, hoặc tóm tắt chương... vào đây"
                            className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-sm"
                        />
                    </div>
                    <div className="space-y-4">
                        <h3 className="text-xl font-bold text-indigo-400 flex items-center gap-3">
                            <span className="bg-indigo-600 text-white rounded-full h-8 w-8 flex items-center justify-center font-mono text-lg">2</span>
                            Thiết lập cấu trúc đề thi
                        </h3>
                        <div className="overflow-x-auto bg-gray-800 p-2 rounded-md border border-gray-700 max-h-80">
                            <table className="w-full text-sm text-left min-w-[600px]">
                                <thead className="sticky top-0 bg-gray-700 z-10">
                                    <tr>
                                        <th className="p-3 font-semibold">Loại câu hỏi</th>
                                        {difficultyLevels.map(level => <th key={level} className="p-3 text-center font-semibold">{level}</th>)}
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-700">
                                    {questionTypesForAi.map(type => (
                                        <tr key={type} className="hover:bg-gray-700/50">
                                            <td className="p-2 font-medium">{questionTypeTranslations[type]}</td>
                                            {difficultyLevels.map(level => (
                                                <td key={level} className="p-1">
                                                    <input
                                                        type="number"
                                                        min="0"
                                                        value={aiExamMatrix[type]?.[level] || ''}
                                                        onChange={e => handleAiExamMatrixChange(type, level, e.target.value)}
                                                        className="w-full bg-gray-600 border border-gray-500 rounded-md py-1 px-2 text-center"
                                                        placeholder="0"
                                                    />
                                                </td>
                                            ))}
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                </div>
                 <div className="pt-6 border-t border-gray-700">
                    <button 
                        type="button" 
                        onClick={handleGenerateAiExam}
                        disabled={isAiExamGenerating || !aiExamSourceLesson || !aiExamContext}
                        className="w-full bg-teal-600 hover:bg-teal-700 text-white font-bold py-3 px-4 rounded-md transition-colors duration-300 text-base flex items-center justify-center gap-2 disabled:bg-gray-500 disabled:cursor-wait"
                    >
                        {isAiExamGenerating ? (
                           <>
                                <svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>
                                AI đang soạn đề...
                           </>
                        ) : (
                           <><SparklesIcon /> Tạo câu hỏi bằng AI</>
                        )}
                    </button>
                </div>
            </div>
        );
      case 'sections':
        const questionMap = new Map(questions.map(q => [q.id, q]));
        return (
            <div className="space-y-6">
                {sections.map(section => (
                    <div key={section.id} className="bg-gray-900/50 p-4 rounded-lg border border-gray-700">
                        <div className="flex justify-between items-center mb-4 gap-4">
                            <input 
                                type="text" 
                                value={section.title} 
                                onChange={e => handleUpdateSection(section.id, 'title', e.target.value)} 
                                className="bg-gray-700 text-lg font-bold p-2 rounded-md flex-grow"
                                placeholder="Tiêu đề phần"
                            />
                             <div className="flex items-center gap-2">
                                <label className="text-sm text-gray-400 shrink-0">Tổng điểm phần</label>
                                <input 
                                    type="number"
                                    step="any"
                                    value={section.totalPoints ?? ''}
                                    onChange={e => handleUpdateSection(section.id, 'totalPoints', e.target.value)}
                                    placeholder="Tự động"
                                    className="bg-gray-700 p-2 rounded-md w-28"
                                    min="0"
                                />
                                {section.questionIds.length > 0 && typeof section.totalPoints === 'number' && (
                                    <span className="text-xs text-gray-400 whitespace-nowrap">
                                        ({formatPoints(section.totalPoints / section.questionIds.length)} đ/câu)
                                    </span>
                                )}
                             </div>
                            <button onClick={() => handleRemoveSection(section.id)} className="p-2 text-red-400 hover:bg-red-500/20 rounded-full"><TrashIcon/></button>
                        </div>
                        <textarea
                            value={section.description}
                            onChange={e => handleUpdateSection(section.id, 'description', e.target.value)}
                            rows={2}
                            placeholder="Mô tả hoặc hướng dẫn cho phần này (tùy chọn)..."
                            className="w-full bg-gray-700 p-2 rounded-md text-sm mb-4"
                        />
                        <div className="space-y-2">
                            {section.questionIds.map((qId, index) => {
                                const q = questionMap.get(qId);
                                const pointsForThisQuestion = questionPoints[qId];
                                // FIX: The compiler incorrectly infers `q` as `unknown`. Casting to `Question` allows safe access to its properties.
                                return q ? (
                                    <div key={qId} className="flex items-center justify-between bg-gray-700/50 p-2 rounded-md text-sm">
                                        <p className="flex-grow truncate"><span className="font-mono mr-2">{index+1}.</span> <MathRenderer text={(q as Question).questionText} /></p>
                                        <div className="flex items-center gap-2 shrink-0 ml-2">
                                            {pointsForThisQuestion !== undefined && (
                                                <span className="text-xs text-gray-400 bg-gray-800 px-2 py-1 rounded">
                                                    {formatPoints(pointsForThisQuestion)}đ
                                                </span>
                                            )}
                                            <button onClick={() => handleRemoveQuestionFromSection(section.id, qId)} className="p-1 text-red-400 hover:bg-red-500/20 rounded-full"><TrashIcon className="h-4 w-4"/></button>
                                        </div>
                                    </div>
                                ) : null;
                            })}
                        </div>
                        <div className="flex gap-2 mt-4">
                            <button type="button" onClick={() => { setPickerTargetSectionId(section.id); setIsPickerModalOpen(true); }} className="text-sm bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-3 rounded-md flex items-center gap-2"><PlusIcon/> Thêm từ thư viện</button>
                            <button type="button" onClick={() => { setPickerTargetSectionId(section.id); setIsAddQuestionModalOpen(true); }} className="text-sm bg-sky-600 hover:bg-sky-700 text-white font-bold py-2 px-3 rounded-md flex items-center gap-2"><PlusIcon/> Tạo câu hỏi mới</button>
                            <button type="button" onClick={() => { setAiSectionTargetId(section.id); setIsAiSectionModalOpen(true); }} className="text-sm bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-3 rounded-md flex items-center gap-2"><SparklesIcon/> Tạo bằng AI</button>
                        </div>
                    </div>
                ))}
                <button type="button" onClick={handleAddSection} className="w-full bg-indigo-800 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md flex items-center justify-center gap-2">
                    <PlusIcon /> Thêm phần mới
                </button>
            </div>
        );
      default: return null;
    }
  }

  return (
    <>
    <div className="bg-gray-800 p-6 rounded-lg shadow-xl max-w-5xl mx-auto">
      <h2 className="text-2xl font-bold mb-4">Tạo Đề Thi Mới</h2>
      <form onSubmit={handleCreateExam} className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label htmlFor="examName" className="block text-sm font-medium text-gray-300">Tên đề thi</label>
            <input type="text" id="examName" value={examName} onChange={e => setExamName(e.target.value)} className="mt-1 block w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" required />
          </div>
          <div>
            <label htmlFor="timeLimit" className="block text-sm font-medium text-gray-300">Thời gian làm bài (phút)</label>
            <input type="number" id="timeLimit" value={timeLimit} onChange={e => setTimeLimit(Math.max(1, parseInt(e.target.value) || 1))} className="mt-1 block w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" min="1" required/>
          </div>
          <div>
            <label htmlFor="examPassword" className="block text-sm font-medium text-gray-300">Mật khẩu (tùy chọn)</label>
            <input type="password" id="examPassword" value={password} onChange={e => setPassword(e.target.value)} className="mt-1 block w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-3" placeholder="Bỏ trống nếu không cần" />
          </div>
        </div>
        
        <div className="mb-6 border-b border-gray-700">
          <nav className="-mb-px flex space-x-8" aria-label="Tabs">
            <button type="button" onClick={() => handleModeChange('manual')} className={`${creationMode === 'manual' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Nhập thủ công</button>
            <button type="button" onClick={() => handleModeChange('auto')} className={`${creationMode === 'auto' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Lấy tự động</button>
            <button type="button" onClick={() => handleModeChange('ai')} className={`${creationMode === 'ai' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Soạn đề bằng AI</button>
            <button type="button" onClick={() => handleModeChange('sections')} className={`${creationMode === 'sections' ? 'border-indigo-500 text-indigo-400' : 'border-transparent text-gray-400 hover:text-gray-200 hover:border-gray-500'} whitespace-nowrap py-4 px-1 border-b-2 font-medium text-sm`}>Tạo theo từng phần</button>
          </nav>
        </div>

        {renderCreationModeOptions()}
        
        {creationMode !== 'sections' && selectedQuestionsForDisplay.length > 0 && (
          <div className="mt-6">
            <h3 className="text-lg font-semibold mb-2">Các câu hỏi đã chọn ({selectedQuestionsForDisplay.length})</h3>
             <div className="space-y-2 max-h-80 overflow-y-auto p-2 border border-gray-700 rounded-md bg-gray-900/50">
              {selectedQuestionsForDisplay.map(q => (
                  <div key={q.id} className="bg-gray-700/50 p-2 rounded-md flex items-center justify-between">
                       <label className="flex items-start space-x-2 text-sm flex-grow"><input type="checkbox" checked={true} onChange={() => handleQuestionToggle(q.id)} className="mt-1 h-4 w-4 rounded border-gray-500 text-indigo-600 focus:ring-indigo-500"/>
                          <span className="flex-grow"><MathRenderer text={q.questionText} /></span>
                        </label>
                        <div className="flex items-center shrink-0 ml-4">
                            <input type="number" step="any" min="0" value={questionPoints[q.id] ?? ''} onChange={(e) => handlePointChange(q.id, e.target.value)} className="w-20 bg-gray-600 border border-gray-500 rounded-md py-1 px-2 text-xs"/>
                            <span className="text-xs ml-2 text-gray-400">điểm</span>
                        </div>
                  </div>
              ))}
            </div>
          </div>
        )}
        
        <div className="bg-gray-700 p-3 rounded-md flex flex-col md:flex-row justify-between items-center gap-4">
            <p>Đã chọn: <span className="font-bold text-indigo-400">{finalQuestionIds.length}</span> câu hỏi. 
            Tổng điểm: <span className="font-bold text-green-400">{totalPoints.toFixed(2)}</span></p>
            {creationMode !== 'sections' && <button type="button" onClick={handleDistributePoints} disabled={selectedQuestionsForDisplay.length === 0} className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded-md text-sm disabled:bg-gray-500 disabled:cursor-not-allowed">Phân phối đều thang điểm 10</button>}
        </div>
        <button type="submit" className="w-full bg-green-600 hover:bg-green-700 text-white font-bold py-3 px-4 rounded-md transition duration-300">Tạo đề thi</button>
      </form>
    </div>
    {isPickerModalOpen && <QuestionPickerModal allQuestions={questions} lessons={lessons} subjects={subjects} existingIds={questionsInExam} onClose={() => setIsPickerModalOpen(false)} onAdd={handleAddQuestionsToSection} />}
    {isAddQuestionModalOpen && <AddQuestionModal subjects={subjects} lessons={lessons} addLesson={addLesson} onAdd={handleQuickAddQuestion} onClose={() => setIsAddQuestionModalOpen(false)} />}
    {isAiSectionModalOpen && <AiSectionGeneratorModal isOpen={isAiSectionModalOpen} onClose={() => setIsAiSectionModalOpen(false)} onSubmit={handleGenerateAiForSection} isLoading={isAiExamGenerating} subjects={subjects} lessons={lessons} addLesson={addLesson} />}
    </>
  );
};

const AiSectionGeneratorModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (config: { lessonId: string; context: string; matrix: Record<string, Partial<Record<Question['difficulty'], number>>>; }) => void;
  isLoading: boolean;
  subjects: Subject[];
  lessons: Lesson[];
  addLesson: (name: string, subjectId: string) => Lesson | null;
}> = ({ isOpen, onClose, onSubmit, isLoading, subjects, lessons, addLesson }) => {
    const [context, setContext] = useState('');
    const [matrix, setMatrix] = useState<Record<string, Partial<Record<Question['difficulty'], number>>>>({});
    const [subjectId, setSubjectId] = useState('');
    const [lessonId, setLessonId] = useState('');
    const [isAddLessonModalOpen, setIsAddLessonModalOpen] = useState(false);
    const [newLessonName, setNewLessonName] = useState('');

    if (!isOpen) return null;

    const handleMatrixChange = (type: QuestionType, difficulty: Question['difficulty'], count: number) => {
        setMatrix(produce(draft => {
            if (!draft[type]) {
                draft[type] = {};
            }
            if (count > 0) {
                draft[type][difficulty] = count;
            } else {
                delete draft[type][difficulty];
            }
        }));
    };

    const handleAddLessonInternal = () => {
        if (!subjectId || !newLessonName) {
            alert("Vui lòng chọn môn học và nhập tên bài học.");
            return;
        }
        const newLesson = addLesson(newLessonName, subjectId);
        if (newLesson) {
            setLessonId(newLesson.id);
            setIsAddLessonModalOpen(false);
            setNewLessonName('');
        }
    }

    const handleSubmit = () => {
        if (!lessonId || !context.trim()) {
            alert("Vui lòng chọn bài học và nhập nội dung để tạo câu hỏi.");
            return;
        }
        onSubmit({ lessonId, context, matrix });
    };

    const filteredLessons = useMemo(() => lessons.filter(l => l.subjectId === subjectId), [lessons, subjectId]);
    
    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-gray-800 p-6 rounded-lg w-full max-w-4xl h-[95vh] flex flex-col space-y-4">
                <h3 className="font-bold text-xl text-indigo-400">Tạo câu hỏi cho phần bằng AI</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                        <label className="block text-sm font-medium text-gray-300 mb-1">Lưu câu hỏi vào Môn học</label>
                        <select value={subjectId} onChange={e => {setSubjectId(e.target.value); setLessonId('');}} className="w-full bg-gray-700 p-2 rounded" required><option value="">-- Chọn Môn --</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                    </div>
                    <div>
                        <label className="block text-sm font-medium text-gray-300 mb-1">Bài học</label>
                        <div className="flex gap-2">
                            <select value={lessonId} onChange={e => setLessonId(e.target.value)} className="w-full bg-gray-700 p-2 rounded" disabled={!subjectId} required><option value="">-- Chọn Bài --</option>{filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                            <button type="button" onClick={() => setIsAddLessonModalOpen(true)} className="p-2 bg-indigo-600 rounded-md shrink-0" disabled={!subjectId}><PlusIcon /></button>
                        </div>
                    </div>
                </div>

                <div className="flex-grow flex flex-col min-h-0">
                    <label className="block text-sm font-medium text-gray-300 mb-1">Nội dung / Ngữ cảnh</label>
                    <textarea
                        value={context}
                        onChange={(e) => setContext(e.target.value)}
                        rows={8}
                        placeholder="Dán một đoạn văn bản, một định nghĩa, hoặc một vài từ khóa liên quan đến các câu hỏi bạn muốn tạo..."
                        className="w-full bg-gray-700 border border-gray-600 rounded-md p-3 text-sm"
                    />
                </div>
                
                <div className="flex-grow flex flex-col min-h-0">
                    <h4 className="text-sm font-medium text-gray-300 mb-2">Số lượng câu hỏi cần tạo</h4>
                    <div className="overflow-auto bg-gray-900/50 p-2 rounded-md">
                        <table className="w-full text-sm text-left">
                            <thead className="sticky top-0 bg-gray-700">
                                <tr>
                                    <th className="p-2">Loại câu hỏi</th>
                                    {difficultyLevels.map(level => <th key={level} className="p-2 text-center">{level}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {questionTypesForAi.map(type => (
                                    <tr key={type} className="border-t border-gray-700">
                                        <td className="p-2 font-semibold capitalize">{questionTypeTranslations[type]}</td>
                                        {difficultyLevels.map(level => (
                                            <td key={level} className="p-1">
                                                <input
                                                    type="number"
                                                    min="0"
                                                    value={matrix[type]?.[level] || ''}
                                                    onChange={e => handleMatrixChange(type, level, parseInt(e.target.value, 10) || 0)}
                                                    className="w-full bg-gray-600 border border-gray-500 rounded-md py-1 px-2 text-center"
                                                    placeholder="0"
                                                />
                                            </td>
                                        ))}
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
                    <button onClick={onClose} disabled={isLoading} className="bg-gray-600 px-4 py-2 rounded-md disabled:opacity-50">Hủy</button>
                    <button onClick={handleSubmit} disabled={isLoading || !context.trim() || !lessonId} className="bg-indigo-600 px-4 py-2 rounded-md flex items-center gap-2 disabled:bg-gray-500 disabled:cursor-wait">
                        {isLoading ? (
                            <><svg className="animate-spin h-5 w-5" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path></svg>Đang tạo...</>
                        ) : (
                            <><SparklesIcon /> Tạo câu hỏi</>
                        )}
                    </button>
                </div>
            </div>
            {isAddLessonModalOpen && (<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-[60]"><div className="bg-gray-800 p-6 rounded-lg w-full max-w-sm space-y-4 border border-indigo-500"><h3 className="font-bold text-lg">Thêm bài học mới</h3><input type="text" value={newLessonName} onChange={e => setNewLessonName(e.target.value)} className="w-full bg-gray-700 rounded-md p-2" placeholder="Tên bài học" autoFocus /><div className="flex justify-end gap-2"><button onClick={() => setIsAddLessonModalOpen(false)} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button><button onClick={handleAddLessonInternal} className="bg-indigo-600 px-4 py-2 rounded-md">Thêm</button></div></div></div>)}
        </div>
    );
};

const QuestionPickerModal: React.FC<{
    allQuestions: Question[],
    lessons: Lesson[],
    subjects: Subject[],
    existingIds: Set<string>,
    onClose: () => void,
    onAdd: (selectedIds: string[]) => void
}> = ({ allQuestions, lessons, subjects, existingIds, onClose, onAdd }) => {
    const [filterLesson, setFilterLesson] = useState('');
    const [filterSubject, setFilterSubject] = useState('');
    const [searchQuery, setSearchQuery] = useState('');
    const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});

    const filteredQuestions = useMemo(() => {
        let questionsToFilter = allQuestions.filter(q => !existingIds.has(q.id));
    
        if (filterSubject) {
            const lessonIdsOfSubject = lessons.filter(l => l.subjectId === filterSubject).map(l => l.id);
            questionsToFilter = questionsToFilter.filter(q => lessonIdsOfSubject.includes(q.lessonId));
        }
        if (filterLesson) {
            questionsToFilter = questionsToFilter.filter(q => q.lessonId === filterLesson);
        }
        if (searchQuery.trim()) {
            const lowercasedQuery = searchQuery.toLowerCase();
            questionsToFilter = questionsToFilter.filter(q => q.questionText.toLowerCase().includes(lowercasedQuery));
        }
    
        return questionsToFilter;
    }, [allQuestions, existingIds, filterSubject, filterLesson, lessons, searchQuery]);
    
    const handleAdd = () => {
        onAdd(Object.keys(selectedIds).filter(id => selectedIds[id]));
    };

    return (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <div className="bg-gray-800 p-6 rounded-lg w-full max-w-3xl h-[90vh] flex flex-col">
                <h3 className="text-xl font-bold mb-4">Chọn câu hỏi</h3>
                <div className="grid grid-cols-2 gap-4 mb-4">
                    <select value={filterSubject} onChange={e => {setFilterSubject(e.target.value); setFilterLesson('');}} className="bg-gray-700 p-2 rounded-md"><option value="">Tất cả môn học</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                    <select value={filterLesson} onChange={e => setFilterLesson(e.target.value)} className="bg-gray-700 p-2 rounded-md" disabled={!filterSubject}><option value="">Tất cả bài học</option>{lessons.filter(l => l.subjectId === filterSubject).map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                </div>
                <div className="mb-4 relative">
                    <input 
                        type="text"
                        value={searchQuery}
                        onChange={e => setSearchQuery(e.target.value)}
                        placeholder="Tìm kiếm câu hỏi..."
                        className="w-full bg-gray-700 border border-gray-600 rounded-md py-2 px-4 pl-10"
                    />
                    <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none">
                        <SearchIcon className="h-5 w-5 text-gray-400" />
                    </div>
                </div>
                <div className="flex-grow overflow-y-auto border border-gray-700 rounded-md p-2 space-y-2">
                    {filteredQuestions.length > 0 ? filteredQuestions.map(q => (
                        <label key={q.id} className={`flex items-start space-x-2 text-sm p-2 rounded-md hover:bg-gray-700/50`}>
                            <input type="checkbox" checked={!!selectedIds[q.id]} onChange={() => setSelectedIds(p => ({...p, [q.id]: !p[q.id]}))} className="mt-1 h-4 w-4 rounded" />
                            <span className="flex-grow"><MathRenderer text={q.questionText} /></span>
                        </label>
                    )) : (
                        <p className="text-gray-400 text-center py-4">Không có câu hỏi nào phù hợp.</p>
                    )}
                </div>
                 <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
                    <button onClick={onClose} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button>
                    <button onClick={handleAdd} className="bg-indigo-600 px-4 py-2 rounded-md">Thêm câu hỏi đã chọn</button>
                </div>
            </div>
        </div>
    );
}

const AddQuestionModal: React.FC<{
    subjects: Subject[], 
    lessons: Lesson[], 
    addLesson: (name: string, subjectId: string) => Lesson | null, 
    onAdd: (q: Omit<Question, 'id'>) => void, 
    onClose: () => void
}> = ({subjects, lessons, addLesson, onAdd, onClose}) => {
    const [questionType, setQuestionType] = useState<QuestionType>('multiple_choice');
    const [lessonId, setLessonId] = useState('');
    const [subjectId, setSubjectId] = useState('');
    const [questionText, setQuestionText] = useState('');
    const [explanation, setExplanation] = useState('');
    const [difficulty, setDifficulty] = useState<Question['difficulty']>('Thông hiểu');
    const [points, setPoints] = useState(1);

    // Type-specific state
    const [mcAnswers, setMcAnswers] = useState<Answer[]>([{text:''},{text:''},{text:''},{text:''}]);
    const [mcCorrectAnswerIndex, setMcCorrectAnswerIndex] = useState(0);

    const [msAnswers, setMsAnswers] = useState<Answer[]>([{text:''},{text:''},{text:''},{text:''}]);
    const [msCorrectAnswerIndices, setMsCorrectAnswerIndices] = useState<number[]>([]);

    const [tfCorrectAnswer, setTfCorrectAnswer] = useState(true);

    const [fibCorrectAnswers, setFibCorrectAnswers] = useState<string[]>(['']);


    const filteredLessons = useMemo(() => lessons.filter(l => l.subjectId === subjectId), [lessons, subjectId]);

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

    const handleFibChange = (index: number, text: string) => setFibCorrectAnswers(produce(draft => { draft[index] = text; }));
    const handleAddFib = () => setFibCorrectAnswers(produce(draft => { draft.push(''); }));
    const handleRemoveFib = (index: number) => {
        if(fibCorrectAnswers.length <= 1) return;
        setFibCorrectAnswers(produce(draft => { draft.splice(index, 1); }));
    };

    const handleSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!lessonId || !questionText) {
            alert("Vui lòng điền đầy đủ thông tin.");
            return;
        }

        let questionData: Omit<Question, 'id'> | null = null;
        const baseData = { lessonId, questionText, explanation, difficulty, points, imageUrl: undefined };
        
        try {
            switch(questionType) {
                case 'multiple_choice': {
                    if (mcAnswers.some(a => !a.text.trim())) throw new Error("Vui lòng điền tất cả các đáp án.");
                    const mcQuestion: Omit<MultipleChoiceQuestion, 'id'> = { ...baseData, type: 'multiple_choice', answers: mcAnswers, correctAnswerIndex: mcCorrectAnswerIndex };
                    questionData = mcQuestion;
                    break;
                }
                case 'multiple_select': {
                    if (msAnswers.some(a => !a.text.trim())) throw new Error("Vui lòng điền tất cả các đáp án.");
                    if (msCorrectAnswerIndices.length === 0) throw new Error("Vui lòng chọn ít nhất một đáp án đúng.");
                    const msQuestion: Omit<MultipleSelectQuestion, 'id'> = { ...baseData, type: 'multiple_select', answers: msAnswers, correctAnswerIndices: msCorrectAnswerIndices };
                    questionData = msQuestion;
                    break;
                }
                case 'true_false': {
                    const tfQuestion: Omit<TrueFalseQuestion, 'id'> = { ...baseData, type: 'true_false', correctAnswer: tfCorrectAnswer };
                    questionData = tfQuestion;
                    break;
                }
                case 'fill_in_blank': {
                    const answers = fibCorrectAnswers.map(ans => ans.split(';').map(a => a.trim())).filter(arr => arr.length > 0 && arr[0] !== '');
                    if (answers.length === 0) throw new Error("Vui lòng cung cấp ít nhất một đáp án đúng.");
                    const fibQuestion: Omit<FillInBlankQuestion, 'id'> = { ...baseData, type: 'fill_in_blank', correctAnswers: answers };
                    questionData = fibQuestion;
                    break;
                }
                default:
                    // This case should not be reachable with the current UI
                    throw new Error("Loại câu hỏi không được hỗ trợ.");
            }
            if (questionData) {
                onAdd(questionData);
            }
        } catch (error) {
            alert(`Lỗi: ${error instanceof Error ? error.message : String(error)}`);
        }
    };

    const renderAnswerFields = () => {
        switch (questionType) {
            case 'multiple_choice':
                return <div className="space-y-3">{mcAnswers.map((answer, index) => <div key={index} className="flex items-center gap-3"><label className="flex-grow flex items-center gap-3 p-2 rounded-md bg-gray-700 has-[:checked]:bg-indigo-900/50 transition-all cursor-pointer"><input type="radio" name="mc-correct" checked={mcCorrectAnswerIndex === index} onChange={() => setMcCorrectAnswerIndex(index)} /><input type="text" value={answer.text} onChange={e => handleMcAnswerChange(index, e.target.value)} placeholder={`Đáp án ${String.fromCharCode(65 + index)}`} className="w-full bg-transparent p-0 border-0 focus:ring-0" /></label><button type="button" onClick={() => handleRemoveMcAnswer(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20 shrink-0"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddMcAnswer} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm đáp án</button></div>;
            case 'multiple_select':
                return <div className="space-y-3">{msAnswers.map((answer, index) => <div key={index} className="flex items-center gap-3"><label className="flex-grow flex items-center gap-3 p-2 rounded-md bg-gray-700 has-[:checked]:bg-indigo-900/50 transition-all cursor-pointer"><input type="checkbox" checked={msCorrectAnswerIndices.includes(index)} onChange={() => handleMsIndexChange(index)} /><input type="text" value={answer.text} onChange={e => handleMsAnswerChange(index, e.target.value)} placeholder={`Đáp án ${String.fromCharCode(65 + index)}`} className="w-full bg-transparent p-0 border-0 focus:ring-0" /></label><button type="button" onClick={() => handleRemoveMsAnswer(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20 shrink-0"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddMsAnswer} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm đáp án</button></div>;
            case 'true_false':
                return <div className="flex gap-4"><label className="flex items-center gap-2"><input type="radio" name="tf-correct" checked={tfCorrectAnswer} onChange={() => setTfCorrectAnswer(true)} /> Đúng</label><label className="flex items-center gap-2"><input type="radio" name="tf-correct" checked={!tfCorrectAnswer} onChange={() => setTfCorrectAnswer(false)} /> Sai</label></div>;
            case 'fill_in_blank':
                return <div className="space-y-3"><p className="text-xs text-gray-400">Dùng `[____]` trong câu hỏi. Nếu có nhiều đáp án đúng cho một ô trống, phân cách bằng dấu `;`.</p>{fibCorrectAnswers.map((ans, index) => <div key={index} className="flex items-center gap-3"><input type="text" value={ans} onChange={e => handleFibChange(index, e.target.value)} placeholder={`Đáp án cho ô trống ${index+1}`} className="w-full bg-gray-700 p-2 rounded" /><button type="button" onClick={() => handleRemoveFib(index)} className="p-2 text-red-400 rounded-full hover:bg-red-500/20"><TrashIcon className="h-4 w-4" /></button></div>)}<button type="button" onClick={handleAddFib} className="text-sm text-indigo-400 hover:underline"><PlusIcon className="inline h-4 w-4"/> Thêm ô trống</button></div>;
            default:
                return null;
        }
    }


    return (
      <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
            <form onSubmit={handleSubmit} className="bg-gray-800 p-6 rounded-lg w-full max-w-2xl h-[90vh] flex flex-col space-y-4">
                <h3 className="text-xl font-bold">Tạo câu hỏi mới</h3>
                <div className="flex-grow overflow-y-auto pr-2 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                        <select value={subjectId} onChange={e => { setSubjectId(e.target.value); setLessonId(''); }} className="w-full bg-gray-700 p-2 rounded" required><option value="">-- Chọn Môn --</option>{subjects.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                        <select value={lessonId} onChange={e => setLessonId(e.target.value)} className="w-full bg-gray-700 p-2 rounded" disabled={!subjectId} required><option value="">-- Chọn Bài --</option>{filteredLessons.map(l => <option key={l.id} value={l.id}>{l.name}</option>)}</select>
                    </div>
                    <div>
                        <label className="text-sm font-medium text-gray-300 mb-1 block">Loại câu hỏi</label>
                        <select value={questionType} onChange={e => setQuestionType(e.target.value as QuestionType)} className="w-full bg-gray-700 p-2 rounded">
                            <option value="multiple_choice">Trắc nghiệm (1 đáp án)</option>
                            <option value="multiple_select">Trắc nghiệm (Nhiều đáp án)</option>
                            <option value="true_false">Đúng/Sai</option>
                            <option value="fill_in_blank">Điền vào chỗ trống</option>
                        </select>
                    </div>
                    <textarea value={questionText} onChange={e => setQuestionText(e.target.value)} rows={4} placeholder="Nội dung câu hỏi..." className="w-full bg-gray-700 p-2 rounded" required />
                    
                    {renderAnswerFields()}
                    
                    <textarea value={explanation} onChange={e => setExplanation(e.target.value)} rows={3} placeholder="Lời giải thích (tùy chọn)..." className="w-full bg-gray-700 p-2 rounded" />
                     <div className="grid grid-cols-2 gap-4">
                        <select value={difficulty} onChange={e => setDifficulty(e.target.value as Question['difficulty'])} className="w-full bg-gray-700 p-2 rounded">
                            {difficultyLevels.map(d => <option key={d} value={d}>{d}</option>)}
                        </select>
                        <input type="number" value={points} onChange={e => setPoints(Number(e.target.value) || 1)} min="0" step="any" placeholder="Điểm" className="w-full bg-gray-700 p-2 rounded" />
                     </div>
                </div>
                 <div className="flex justify-end gap-2 pt-4 border-t border-gray-700">
                    <button type="button" onClick={onClose} className="bg-gray-600 px-4 py-2 rounded-md">Hủy</button>
                    <button type="submit" className="bg-indigo-600 px-4 py-2 rounded-md">Lưu câu hỏi</button>
                </div>
            </form>
        </div>
    )
};

export default CreateExamView;