import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { Exam, Question, MultipleChoiceQuestion, MultipleSelectQuestion, TrueFalseQuestion, TrueFalseMultiQuestion, MatchingQuestion, FillInBlankQuestion, ReadingComprehensionQuestion, SubQuestion } from '../types';
import { produce } from 'immer';
import MathRenderer from './MathRenderer';
import { calculateScore } from '../utils';

interface TakeExamViewProps {
  exam: Exam; 
  questions: Question[];
  onFinish: (attempt: Omit<Omit<any, 'id'>, 'id'>) => void;
  isPractice: boolean;
  forceSubmit: boolean;
}

type QuestionWithSectionInfo = Question & {
    sectionTitle: string;
    sectionDescription: string;
};

const TimeWarningModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  minutesLeft: number;
}> = ({ isOpen, onClose, minutesLeft }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-800 rounded-lg p-6 w-full max-w-sm shadow-xl border-l-4 border-yellow-400">
        <h3 className="text-xl font-bold text-yellow-300">Thông báo thời gian</h3>
        <p className="text-lg text-gray-200 my-4">
          Bạn còn khoảng <span className="font-bold">{minutesLeft}</span> phút để hoàn thành bài thi.
        </p>
        <div className="flex justify-end">
          <button
            onClick={onClose}
            className="bg-yellow-600 hover:bg-yellow-700 text-white font-bold py-2 px-4 rounded-md"
          >
            Đã hiểu
          </button>
        </div>
      </div>
    </div>
  );
};

const TakeExamView: React.FC<TakeExamViewProps> = ({ exam, questions, onFinish, isPractice, forceSubmit }) => {
  const flatQuestions = useMemo((): QuestionWithSectionInfo[] => {
    if (!exam) return [];
    const questionMap = new Map(questions.map(q => [q.id, q]));
    const allQuestions: QuestionWithSectionInfo[] = [];

    exam.sections.forEach(section => {
        section.questionIds.forEach(id => {
            const question = questionMap.get(id);
            if (question) {
// FIX: The compiler fails to infer `question` correctly, causing a spread error. Casting to `Question` resolves this.
                allQuestions.push({
                    ...(question as Question),
                    sectionTitle: section.title,
                    sectionDescription: section.description,
                });
            }
        });
    });
    return allQuestions;
  }, [exam, questions]);

  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [userAnswers, setUserAnswers] = useState<any[]>([]);
  const [timeLeft, setTimeLeft] = useState(0);
  const [practiceFeedback, setPracticeFeedback] = useState<{ [key: number]: boolean | { [key: number]: boolean} }>({});
  const currentQuestion = flatQuestions[currentQuestionIndex];

  // State for Matching questions
  const [shuffledMatchingAnswers, setShuffledMatchingAnswers] = useState<string[]>([]);
  const [dragOverPromptIndex, setDragOverPromptIndex] = useState<number | null>(null);
  
  // State for time warning
  const [isTimeWarningVisible, setIsTimeWarningVisible] = useState(false);
  const hasShownTimeWarning = useRef(false);

  useEffect(() => {
      if (exam) {
          const totalQuestions = exam.sections.reduce((sum, section) => sum + section.questionIds.length, 0);
          setUserAnswers(Array(totalQuestions).fill(null));
          setTimeLeft(exam.timeLimitMinutes * 60);
          hasShownTimeWarning.current = false;
          setIsTimeWarningVisible(false);
      }
  }, [exam]);

  useEffect(() => {
    if (currentQuestion?.type === 'matching') {
        // Shuffle once per question when it becomes the current question
        setShuffledMatchingAnswers([...currentQuestion.answers].sort(() => Math.random() - 0.5));
    }
  }, [currentQuestion]);

  useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, []);
  
  const handleAnswer = useCallback((answer: any, subIndex: number | null = null) => {
      setUserAnswers(produce(draft => {
          if (subIndex !== null) {
              if (!Array.isArray(draft[currentQuestionIndex])) {
                  const numSubQuestions = (flatQuestions[currentQuestionIndex] as ReadingComprehensionQuestion).subQuestions.length;
                  draft[currentQuestionIndex] = Array(numSubQuestions).fill(null);
              }
              draft[currentQuestionIndex][subIndex] = answer;
          } else {
              draft[currentQuestionIndex] = answer;
          }
      }));

      if (isPractice) {
            const mainQuestion = flatQuestions[currentQuestionIndex];
            if (!mainQuestion) return;

            if (subIndex !== null) {
                if (mainQuestion.type === 'reading_comprehension') {
                    const subQuestion = mainQuestion.subQuestions[subIndex];
                    // Only set feedback immediately for single-action answer types
                    if (subQuestion.type !== 'fill_in_blank' && subQuestion.type !== 'multiple_select') {
                        setPracticeFeedback(produce(draft => {
                            if (typeof draft[currentQuestionIndex] !== 'object' || draft[currentQuestionIndex] === null) {
                                draft[currentQuestionIndex] = {};
                            }
                            const subFeedback = draft[currentQuestionIndex] as { [key: number]: boolean };
                            subFeedback[subIndex] = true;
                        }));
                    }
                }
            } else if (
                mainQuestion.type !== 'multiple_select' &&
                mainQuestion.type !== 'matching' &&
                mainQuestion.type !== 'true_false_multi' &&
                mainQuestion.type !== 'fill_in_blank'
            ) {
                setPracticeFeedback(prev => ({ ...prev, [currentQuestionIndex]: true }));
            }
        }
  }, [currentQuestionIndex, flatQuestions, isPractice]);

  const finishAttempt = useCallback(() => {
    if (!exam) return;
    
    const totalPoints = Object.values(exam.questionPoints).reduce((sum: number, p: number) => sum + p, 0);

    const finalScore = flatQuestions.reduce((currentScore: number, q, index) => {
        const userAnswer = userAnswers[index];
        const maxPoints = exam.questionPoints[q.id] || 0;
        return currentScore + calculateScore(q, userAnswer, maxPoints);
    }, 0);


    onFinish({
        quizName: exam.name,
        sections: exam.sections,
        questionPoints: exam.questionPoints,
        userAnswers,
        score: finalScore,
        totalPoints,
        date: new Date().toISOString(),
        isPractice
    });
  }, [userAnswers, flatQuestions, onFinish, exam, isPractice]);
  
  useEffect(() => {
    // Only trigger for timed, non-practice exams
    if (forceSubmit && !isPractice) {
        finishAttempt();
    }
  }, [forceSubmit, isPractice, finishAttempt]);

  useEffect(() => {
    if (!isPractice && exam && exam.timeLimitMinutes > 0) {
      const timer = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) {
            clearInterval(timer);
            finishAttempt();
            return 0;
          }
          
          const warningThreshold = exam.timeLimitMinutes * 60 / 4;
          if (!hasShownTimeWarning.current && prev <= warningThreshold) {
              setIsTimeWarningVisible(true);
              hasShownTimeWarning.current = true;
          }

          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [exam, isPractice, finishAttempt]);

  const handleSubAnswer = useCallback((subIndex: number, answer: any, type: SubQuestion['type']) => {
    if (type === 'multiple_select') {
        const userAnswer = userAnswers[currentQuestionIndex]?.[subIndex];
        const currentAnswers: number[] = Array.isArray(userAnswer) ? userAnswer : [];
        const answerIndex = answer as number;

        const newAnswers = currentAnswers.includes(answerIndex)
            ? currentAnswers.filter(i => i !== answerIndex)
            : [...currentAnswers, answerIndex];

        handleAnswer(newAnswers.sort(), subIndex);
    } else {
        handleAnswer(answer, subIndex);
    }
  }, [userAnswers, currentQuestionIndex, handleAnswer]);

  const handleTfmChange = useCallback((stmtIndex: number, val: boolean) => {
      const q = flatQuestions[currentQuestionIndex] as TrueFalseMultiQuestion;
      if (!q) return;
      const currentAnswers: (boolean | null)[] = userAnswers[currentQuestionIndex] || Array(q.statements.length).fill(null);
      const newAnswers = [...currentAnswers];
      newAnswers[stmtIndex] = val;

      setUserAnswers(produce(draft => {
          draft[currentQuestionIndex] = newAnswers;
      }));

      if (isPractice) {
          const allAnswered = newAnswers.every(ans => ans !== null && ans !== undefined);
          if (allAnswered) {
              setPracticeFeedback(prev => ({...prev, [currentQuestionIndex]: true}));
          }
      }
  }, [currentQuestionIndex, flatQuestions, userAnswers, isPractice]);
  
  const formatTime = (seconds: number) => {
    const minutes = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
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

  const renderSubQuestion = (subQ: SubQuestion, subIndex: number) => {
    const userAnswer = userAnswers[currentQuestionIndex]?.[subIndex];
    const answeredInPractice = (practiceFeedback[currentQuestionIndex] as any)?.[subIndex];

    switch (subQ.type) {
        case 'multiple_choice': {
            return (
                <div className="space-y-2">
                    {subQ.answers.map((answer, index) => {
                        let btnClass = 'w-full text-left p-2 rounded-md transition text-sm border-2 border-gray-600 hover:bg-gray-600 flex items-center gap-2';
                        if (isPractice && answeredInPractice) {
                            if(index === subQ.correctAnswerIndex) btnClass += ' bg-green-500/30 border-green-500';
                            else if(userAnswer === index) btnClass += ' bg-red-500/30 border-red-500';
                        } else if (userAnswer === index) {
                             btnClass += ' bg-indigo-600/50 border-indigo-500';
                        }
                        return <button key={index} onClick={() => handleSubAnswer(subIndex, index, 'multiple_choice')} className={btnClass} disabled={answeredInPractice}><span className="font-mono mr-1">{String.fromCharCode(65 + index)}.</span> <MathRenderer text={answer.text} /></button>
                    })}
                </div>
            );
        }
        case 'multiple_select': {
            const showCheckButton = isPractice && !answeredInPractice;
            return (
                  <>
                    <div className="space-y-3">
                        {subQ.answers.map((answer, index) => {
                             let baseClass = 'w-full text-left p-3 rounded-md transition border-2 border-gray-600 flex items-center gap-3 text-sm';
                             const isSelected = userAnswer?.includes(index);
                             if (isPractice && answeredInPractice) {
                                 if (subQ.correctAnswerIndices.includes(index)) baseClass += ' bg-green-500/30 border-green-500';
                                 else if (isSelected) baseClass += ' bg-red-500/30 border-red-500';
                             } else if (isSelected) {
                                 baseClass += ' bg-indigo-600/50 border-indigo-500';
                             }
                            return <label key={index} className={baseClass}><input type="checkbox" checked={isSelected || false} onChange={() => handleSubAnswer(subIndex, index, 'multiple_select')} disabled={answeredInPractice} className="h-4 w-4 shrink-0"/> <MathRenderer text={answer.text} /></label>
                        })}
                    </div>
                    {showCheckButton && (
                        <div className="mt-2">
                            <button 
                                onClick={() => setPracticeFeedback(produce(draft => {
                                    if (typeof draft[currentQuestionIndex] !== 'object' || draft[currentQuestionIndex] === null) draft[currentQuestionIndex] = {};
                                    const subFeedback = draft[currentQuestionIndex] as { [key: number]: boolean };
                                    subFeedback[subIndex] = true;
                                }))}
                                className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-1 px-3 rounded-md text-xs"
                            >
                                Kiểm tra
                            </button>
                        </div>
                    )}
                  </>
            );
        }
        case 'true_false': {
            return (
                <div className="flex gap-2">
                    {[true, false].map(val => {
                         let btnClass = 'px-3 py-1 text-sm rounded-md transition border border-gray-600';
                         if (isPractice && answeredInPractice) {
                             if(val === subQ.correctAnswer) btnClass += ' bg-green-600';
                             else if (userAnswer === val) btnClass += ' bg-red-600 opacity-50';
                         } else if (userAnswer === val) {
                              btnClass += ' bg-indigo-600';
                         }
                        return <button key={`${val}`} onClick={() => handleSubAnswer(subIndex, val, 'true_false')} className={btnClass} disabled={answeredInPractice}>{val ? 'Đúng' : 'Sai'}</button>
                    })}
                </div>
            );
        }
        case 'fill_in_blank': {
            const showCheckButton = isPractice && !answeredInPractice;

            let inputClass = "w-full bg-gray-700 border border-gray-600 p-2 rounded-md text-sm";
            let isCorrect = false;
        
            if (isPractice && answeredInPractice) {
                const typedAnswer = userAnswer || '';
                isCorrect = subQ.correctAnswers[0].some(ans => ans.toLowerCase().trim() === typedAnswer.toLowerCase().trim());
                if (isCorrect) {
                    inputClass += ' bg-green-500/20 border-green-500';
                } else {
                    inputClass += ' bg-red-500/20 border-red-500';
                }
            }
        
            const checkAnswer = () => {
                setPracticeFeedback(produce(draft => {
                    if (typeof draft[currentQuestionIndex] !== 'object' || draft[currentQuestionIndex] === null) {
                        draft[currentQuestionIndex] = {};
                    }
                    const subFeedback = draft[currentQuestionIndex] as { [key: number]: boolean };
                    subFeedback[subIndex] = true;
                }));
            };
            
            return (
                 <div>
                     <div className="text-sm mb-2"><MathRenderer text={subQ.questionText.replace(/\[____\]/g, ' ______ ')} /></div>
                     <input type="text" value={userAnswer || ''} onChange={(e) => handleSubAnswer(subIndex, e.target.value, 'fill_in_blank')} disabled={answeredInPractice} className={inputClass} />
                     {showCheckButton && (
                         <div className="mt-2">
                             <button onClick={checkAnswer} className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-1 px-3 rounded-md text-xs">
                                 Kiểm tra
                             </button>
                         </div>
                     )}
                     {isPractice && answeredInPractice && !isCorrect && (
                         <div className="mt-2 text-xs">
                             <p>Đáp án đúng: <span className="font-bold text-green-400">{subQ.correctAnswers[0].join(' hoặc ')}</span></p>
                         </div>
                     )}
                 </div>
            );
        }
        default: return null;
    }
  }

  const renderQuestion = () => {
      const q = currentQuestion;
      const userAnswer = userAnswers[currentQuestionIndex];
      const answeredInPractice = !!practiceFeedback[currentQuestionIndex];

      switch (q.type) {
          case 'multiple_choice':
              return (
                  <div className="space-y-3">
                      {q.answers.map((answer, index) => {
                          let btnClass = 'w-full text-left p-4 rounded-md transition border-2 border-gray-600 hover:bg-gray-600 flex items-center gap-2';
                          if (isPractice && answeredInPractice) {
                              if(index === q.correctAnswerIndex) btnClass += ' bg-green-500/30 border-green-500';
                              else if(userAnswer === index) btnClass += ' bg-red-500/30 border-red-500';
                          } else if (userAnswer === index) {
                               btnClass += ' bg-indigo-600/50 border-indigo-500';
                          }
                          return <button key={index} onClick={() => handleAnswer(index)} className={btnClass} disabled={answeredInPractice}><span className="font-mono mr-1">{String.fromCharCode(65 + index)}.</span> <MathRenderer text={answer.text} /></button>
                      })}
                  </div>
              );
          case 'multiple_select':
              const handleSelect = (index: number) => {
                  const currentAnswers: number[] = userAnswer || [];
                  const newAnswers = currentAnswers.includes(index) ? currentAnswers.filter(i => i !== index) : [...currentAnswers, index];
                  handleAnswer(newAnswers.sort());
              }
              const showCheckButton = isPractice && !answeredInPractice;
              return (
                  <>
                    <div className="space-y-3">
                        {q.answers.map((answer, index) => {
                            let baseClass = 'w-full text-left p-4 rounded-md transition border-2 border-gray-600 flex items-center gap-3';
                            const isSelected = userAnswer?.includes(index);
                            if (isPractice && answeredInPractice) {
                                if (q.correctAnswerIndices.includes(index)) baseClass += ' bg-green-500/30 border-green-500';
                                else if (isSelected) baseClass += ' bg-red-500/30 border-red-500';
                            } else if (isSelected) {
                                baseClass += ' bg-indigo-600/50 border-indigo-500';
                            }
                            return <label key={index} className={baseClass}><input type="checkbox" checked={isSelected || false} onChange={() => handleSelect(index)} disabled={answeredInPractice} className="h-5 w-5 shrink-0"/> <MathRenderer text={answer.text} /></label>
                        })}
                    </div>
                    {showCheckButton && (
                      <div className="mt-4 text-center">
                          <button 
                              onClick={() => setPracticeFeedback(prev => ({...prev, [currentQuestionIndex]: true}))}
                              className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded-md"
                          >
                              Kiểm tra đáp án
                          </button>
                      </div>
                    )}
                  </>
              );
          case 'true_false':
              return (
                  <div className="flex gap-4">
                      {[true, false].map(val => {
                           let btnClass = 'p-4 rounded-md transition border-2 border-gray-600 hover:bg-gray-600 flex-grow';
                           if (isPractice && answeredInPractice) {
                               if(val === q.correctAnswer) btnClass += ' bg-green-500/30 border-green-500';
                               else if (userAnswer === val) btnClass += ' bg-red-500/30 border-red-500';
                           } else if (userAnswer === val) {
                                btnClass += ' bg-indigo-600/50 border-indigo-500';
                           }
                          return <button key={`${val}`} onClick={() => handleAnswer(val)} className={btnClass} disabled={answeredInPractice}>{val ? 'Đúng' : 'Sai'}</button>
                      })}
                  </div>
              );
          case 'true_false_multi': {
              return (
                  <div className="space-y-3">
                      {q.statements.map((stmt, i) => {
                        const statementAnswer = userAnswer?.[i];
                        const isQuestionAnsweredInPractice = isPractice && answeredInPractice;

                        const getLabelClass = (value: boolean) => {
                            let baseClass = 'w-full text-left p-3 rounded-md transition border-2 border-gray-600 flex items-center gap-3 cursor-pointer';
                            const isSelected = statementAnswer === value;
                            
                            if (isQuestionAnsweredInPractice) {
                                const isCorrect = q.correctAnswers[i] === value;
                                if (isCorrect) {
                                    baseClass += ' bg-green-500/30 border-green-500';
                                } else if (isSelected) {
                                    baseClass += ' bg-red-500/30 border-red-500';
                                }
                                baseClass += ' cursor-default';
                            } else if (isSelected) {
                                baseClass += ' bg-indigo-600/50 border-indigo-500';
                            } else {
                                baseClass += ' hover:bg-gray-600';
                            }
                            
                            return baseClass;
                        };

                        return (
                           <div key={i} className="p-3 bg-gray-900/50 rounded-md">
                               <div className="mb-2">{i+1}. <MathRenderer text={stmt} /></div>
                               <div className="flex gap-4">
                                   <label className={getLabelClass(true)}>
                                      <input
                                        type="radio"
                                        name={`tfm-answer-${q.id}-${i}`}
                                        checked={statementAnswer === true}
                                        onChange={() => handleTfmChange(i, true)}
                                        disabled={isQuestionAnsweredInPractice}
                                        className="h-4 w-4 shrink-0 text-indigo-600 focus:ring-indigo-500 border-gray-500 bg-gray-800"
                                      />
                                      Đúng
                                    </label>
                                    <label className={getLabelClass(false)}>
                                      <input
                                        type="radio"
                                        name={`tfm-answer-${q.id}-${i}`}
                                        checked={statementAnswer === false}
                                        onChange={() => handleTfmChange(i, false)}
                                        disabled={isQuestionAnsweredInPractice}
                                        className="h-4 w-4 shrink-0 text-indigo-600 focus:ring-indigo-500 border-gray-500 bg-gray-800"
                                      />
                                      Sai
                                    </label>
                               </div>
                           </div>
                        )
                      })}
                  </div>
              );
            }
           case 'matching':
                const showMatchingCheckButton = isPractice && !answeredInPractice;
                const assignedAnswerIndices = useMemo(() => new Set(userAnswer?.filter((i: number | null) => i !== null) || []), [userAnswer]);
                const unassignedAnswers = useMemo(() => 
                    shuffledMatchingAnswers
                        .map((text, index) => ({ text, originalIndex: q.answers.indexOf(text), shuffledIndex: index }))
                        .filter(item => !assignedAnswerIndices.has(item.originalIndex)),
                    [shuffledMatchingAnswers, q.answers, assignedAnswerIndices]
                );

                const handleDragStart = (e: React.DragEvent, type: 'pool' | 'slot', index: number) => {
                    e.dataTransfer.setData('source', JSON.stringify({ type, index }));
                    e.dataTransfer.effectAllowed = 'move';
                }

                const handleDrop = (e: React.DragEvent, targetPromptIndex: number) => {
                    e.preventDefault();
                    setDragOverPromptIndex(null);
                    const sourceData = JSON.parse(e.dataTransfer.getData('source'));
                    if (!sourceData) return;

                    const currentAnswers: (number | null)[] = userAnswer || Array(q.prompts.length).fill(null);
                    const newAnswers = [...currentAnswers];
                    
                    let draggedOriginalIndex: number | null;
                    if (sourceData.type === 'pool') {
                        const answerText = shuffledMatchingAnswers[sourceData.index];
                        draggedOriginalIndex = q.answers.indexOf(answerText);
                    } else { // 'slot'
                        draggedOriginalIndex = newAnswers[sourceData.index];
                    }
                    
                    if (draggedOriginalIndex === null || draggedOriginalIndex === undefined) return;

                    const existingAnswerInTarget = newAnswers[targetPromptIndex];

                    newAnswers[targetPromptIndex] = draggedOriginalIndex;
                    
                    if (sourceData.type === 'slot') {
                        newAnswers[sourceData.index] = existingAnswerInTarget;
                    } else {
                        const previousPromptIndex = newAnswers.findIndex((ans, idx) => ans === draggedOriginalIndex && idx !== targetPromptIndex);
                        if (previousPromptIndex !== -1) {
                            newAnswers[previousPromptIndex] = existingAnswerInTarget;
                        }
                    }
                    
                    handleAnswer(newAnswers);
                };

               return (
                <>
                    <div className="flex flex-col md:flex-row gap-8">
                        {/* Left Column: Prompts and Drop Zones */}
                        <div className="w-full md:w-2/3 space-y-3">
                            <div className="grid grid-cols-[auto,1fr] gap-x-4">
                                <h4 className="font-semibold text-gray-400">Cột A</h4>
                                <h4 className="font-semibold text-gray-400">Nối với Cột B</h4>
                            </div>
                            {q.prompts.map((prompt, i) => {
                                const matchedOriginalIndex = userAnswer?.[i];
                                const isMatched = matchedOriginalIndex !== null && matchedOriginalIndex !== undefined;

                                let correctPairAnswerText: string | undefined;
                                let isCorrect: boolean | null = null;
                                if (answeredInPractice) {
                                    correctPairAnswerText = q.correctPairs.find(p => p.prompt === prompt)?.answer;
                                    if (isMatched) {
                                        isCorrect = q.answers[matchedOriginalIndex] === correctPairAnswerText;
                                    } else {
                                        isCorrect = false;
                                    }
                                }

                                let dropZoneClass = 'border-2 border-dashed border-gray-600 rounded-md p-3 min-h-[52px] w-full flex flex-col items-center justify-center transition-colors';
                                if (dragOverPromptIndex === i) {
                                    dropZoneClass += ' bg-indigo-500/20 border-indigo-500';
                                }

                                return (
                                    <div key={i} className="grid grid-cols-[auto,1fr] gap-x-4 items-stretch">
                                        <div className="bg-gray-700 p-3 rounded-md flex items-center">
                                            <MathRenderer text={prompt} />
                                        </div>
                                        <div
                                            onDragOver={(e) => { if (!answeredInPractice) { e.preventDefault(); setDragOverPromptIndex(i); } }}
                                            onDragLeave={() => setDragOverPromptIndex(null)}
                                            onDrop={(e) => { if (!answeredInPractice) handleDrop(e, i) }}
                                            className={dropZoneClass}
                                        >
                                            {isMatched ? (
                                                <div
                                                    draggable={!answeredInPractice}
                                                    onDragStart={(e) => { if (!answeredInPractice) handleDragStart(e, 'slot', i) }}
                                                    className={`w-full text-center p-2 rounded-md ${answeredInPractice ? '' : 'cursor-move hover:bg-gray-600/50'} ${isCorrect === true ? 'bg-green-500/10 border-green-500 border' : ''} ${isCorrect === false ? 'bg-red-500/10 border-red-500 border' : 'bg-gray-700'}`}
                                                >
                                                    <MathRenderer text={q.answers[matchedOriginalIndex!]} />
                                                    {isCorrect === false && (
                                                        <div className="text-xs mt-1 text-green-400 border-t border-gray-600 pt-1">
                                                            Đúng: <MathRenderer text={correctPairAnswerText || ''} />
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                !answeredInPractice ? <span className="text-gray-500 text-sm">Thả vào đây</span> :  <div className="text-center"><span className="text-red-400 text-sm">(Bỏ trống)</span><div className="text-xs mt-1 text-green-400">Đúng: <MathRenderer text={correctPairAnswerText || ''} /></div></div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        {/* Right Column: Draggable Answers */}
                        {!answeredInPractice && (
                            <div className="w-full md:w-1/3 space-y-3">
                                <h4 className="font-semibold text-gray-400">Cột B (Kéo để nối)</h4>
                                {unassignedAnswers.map(({ text, shuffledIndex }) => (
                                    <div
                                        key={shuffledIndex}
                                        draggable
                                        onDragStart={(e) => handleDragStart(e, 'pool', shuffledIndex)}
                                        className="bg-gray-700 p-3 rounded-md cursor-move hover:bg-gray-600"
                                    >
                                        <MathRenderer text={text} />
                                    </div>
                                ))}
                                {unassignedAnswers.length === 0 && <p className="text-sm text-gray-500 text-center p-4">Tất cả đã được nối.</p>}
                            </div>
                        )}
                    </div>
                    {showMatchingCheckButton && (
                        <div className="mt-6 text-center">
                            <button 
                                onClick={() => setPracticeFeedback(prev => ({...prev, [currentQuestionIndex]: true}))}
                                className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded-md"
                            >
                                Kiểm tra đáp án
                            </button>
                        </div>
                    )}
                </>
               );
           case 'fill_in_blank': {
              const handleFill = (val: string) => {
                  handleAnswer([val]);
              }
              const showCheckButton = isPractice && !answeredInPractice;

                let inputClass = "w-full bg-gray-700 border border-gray-600 p-2 rounded-md";
                let isCorrect = false;

                if (isPractice && answeredInPractice) {
                    const typedAnswer = userAnswer?.[0] || '';
                    isCorrect = q.correctAnswers[0].some(ans => ans.toLowerCase().trim() === typedAnswer.toLowerCase().trim());
                    
                    if (isCorrect) {
                        inputClass += ' bg-green-500/20 border-green-500';
                    } else {
                        inputClass += ' bg-red-500/20 border-red-500';
                    }
                }

               return (
                   <div>
                       <div className="text-lg mb-4"><MathRenderer text={q.questionText.replace(/\[____\]/g, ' ______ ')} /></div>
                       <input type="text" value={userAnswer?.[0] || ''} onChange={(e) => handleFill(e.target.value)} disabled={answeredInPractice} className={inputClass} />
                       {showCheckButton && (
                            <div className="mt-4 text-center">
                                <button 
                                    onClick={() => setPracticeFeedback(prev => ({...prev, [currentQuestionIndex]: true}))}
                                    className="bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded-md"
                                >
                                    Kiểm tra đáp án
                                </button>
                            </div>
                        )}
                        
                        {isPractice && answeredInPractice && !isCorrect && (
                            <div className="mt-4 text-sm">
                                <p>Đáp án đúng: <span className="font-bold text-green-400">{q.correctAnswers[0].join(' hoặc ')}</span></p>
                            </div>
                        )}
                   </div>
               );
            }
           case 'reading_comprehension':
                return (
                    <div className="space-y-6">
                        {q.subQuestions.map((subQ, subIndex) => {
                            const answeredSubInPractice = (practiceFeedback[currentQuestionIndex] as any)?.[subIndex];
                            return (
                                <div key={subIndex} className="bg-gray-900/50 p-4 rounded-lg">
                                    <div className="flex justify-between items-center font-semibold mb-3">
                                        <span>Câu hỏi con {subIndex + 1}: <MathRenderer text={subQ.questionText} /></span>
                                        <div className="flex items-center gap-2 text-xs shrink-0 ml-2">
                                            <span className="text-gray-400">({subQ.points}đ)</span>
                                            <span className={`px-1.5 py-0.5 font-bold rounded ${getDifficultyClass(subQ.difficulty)}`}>{subQ.difficulty}</span>
                                        </div>
                                    </div>
                                    {renderSubQuestion(subQ, subIndex)}
                                     {isPractice && answeredSubInPractice && subQ.explanation && (
                                        <div className="mt-4 p-3 bg-gray-700/50 rounded-md border-l-4 border-yellow-500">
                                            <h4 className="font-bold text-yellow-400 text-sm">Lời giải câu con</h4>
                                            <div className="mt-2 text-gray-300 text-sm"><MathRenderer text={subQ.explanation} /></div>
                                        </div>
                                    )}
                                </div>
                            )
                        })}
                    </div>
                );
          default: return <p>Loại câu hỏi không được hỗ trợ.</p>
      }
  }
  
  if (!exam) return <div className="text-center p-8 bg-gray-800 rounded-lg"><h2 className="text-xl font-bold">Đang tải đề thi...</h2></div>;
  if (!currentQuestion) return <div className="text-center p-8">Không tìm thấy câu hỏi.</div>;

  const showMainExplanation = isPractice && practiceFeedback[currentQuestionIndex] && currentQuestion.type !== 'reading_comprehension';

  return (
    <div>
      <div className="bg-gray-800 p-4 rounded-lg shadow-xl mb-6">
        <div className="flex justify-between items-center">
            <div>
                <h2 className="text-xl md:text-2xl font-bold">{exam.name}</h2>
                <p className="text-sm text-indigo-300">{currentQuestion.sectionTitle}</p>
            </div>
            {!isPractice && exam.timeLimitMinutes > 0 && (
            <div className="text-lg font-mono bg-red-600 text-white px-3 py-1 rounded">
                {formatTime(timeLeft)}
            </div>
            )}
        </div>
      </div>

      <div className="bg-gray-800 p-6 rounded-lg shadow-xl">
        <div className="flex justify-between items-baseline mb-4">
            <h3 className="font-semibold text-lg text-indigo-400">Câu {currentQuestionIndex + 1}/{flatQuestions.length} ({exam.questionPoints[currentQuestion.id] || 1} điểm)</h3>
            <span className={`px-2 py-1 text-xs font-bold rounded ${getDifficultyClass(currentQuestion.difficulty)}`}>{currentQuestion.difficulty}</span>
        </div>
        
        <div className="text-lg mb-4">
            <MathRenderer text={currentQuestion.questionText} />
        </div>
        
        {currentQuestion.imageUrl && <img src={currentQuestion.imageUrl} alt="Hình ảnh câu hỏi" className="max-w-full md:max-w-md mx-auto rounded-md mb-4" />}
        
        {renderQuestion()}

        {showMainExplanation && (
            <div className="mt-6 p-4 bg-gray-900 rounded-md border-l-4 border-yellow-500">
                <h4 className="font-bold text-yellow-400">Lời giải</h4>
                <div className="mt-2 text-gray-300"><MathRenderer text={currentQuestion.explanation} /></div>
            </div>
        )}
      </div>

      <div className="mt-6 flex justify-between">
        <button onClick={() => setCurrentQuestionIndex(i => Math.max(0, i - 1))} disabled={currentQuestionIndex === 0} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-6 rounded-md disabled:opacity-50">Trước</button>
        {currentQuestionIndex === flatQuestions.length - 1 ? (
          <button onClick={finishAttempt} className="bg-green-600 hover:bg-green-700 text-white font-bold py-2 px-6 rounded-md">Hoàn thành</button>
        ) : (
          <button onClick={() => setCurrentQuestionIndex(i => Math.min(flatQuestions.length - 1, i + 1))} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-6 rounded-md">Tiếp</button>
        )}
      </div>
      <TimeWarningModal
        isOpen={isTimeWarningVisible}
        onClose={() => setIsTimeWarningVisible(false)}
        minutesLeft={Math.ceil(timeLeft / 60)}
      />
    </div>
  );
};

export default TakeExamView;