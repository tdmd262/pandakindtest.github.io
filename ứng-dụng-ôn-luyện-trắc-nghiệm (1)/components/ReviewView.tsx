import React, { useMemo } from 'react';
import { QuizAttempt, Question, View, SubQuestion, ReadingComprehensionQuestion } from '../types';
import MathRenderer from './MathRenderer';
import { calculateScore } from '../utils';

interface ReviewViewProps {
  attempt: QuizAttempt;
  questions: Question[];
  setView: (view: View) => void;
}

type QuestionWithReviewInfo = Question & {
  userAnswer: any;
  userScore: number;
  maxPoints: number;
};

interface SectionForReview {
    title: string;
    description: string;
    questions: QuestionWithReviewInfo[];
}


const getSubQuestionScore = (subQ: SubQuestion, subUserAnswer: any): number => {
    if (subUserAnswer === null || subUserAnswer === undefined) return 0;
    
    let isCorrect = false;
    switch(subQ.type) {
        case 'multiple_choice':
            isCorrect = subUserAnswer === subQ.correctAnswerIndex;
            break;
        case 'multiple_select':
            isCorrect = Array.isArray(subUserAnswer) &&
                        subQ.correctAnswerIndices.length === subUserAnswer.length &&
                        subQ.correctAnswerIndices.every(i => subUserAnswer.includes(i));
            break;
        case 'true_false':
            isCorrect = subUserAnswer === subQ.correctAnswer;
            break;
        case 'fill_in_blank':
            isCorrect = typeof subUserAnswer === 'string' &&
                        subQ.correctAnswers.length > 0 &&
                        subQ.correctAnswers[0].some(ans => ans.toLowerCase().trim() === subUserAnswer.toLowerCase().trim());
            break;
        default:
            isCorrect = false;
    }
    
    return isCorrect ? subQ.points : 0;
};

const getDifficultyClass = (difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao') => {
    switch(difficulty) {
        case 'Nhận biết': return 'bg-green-600 text-green-100';
        case 'Thông hiểu': return 'bg-blue-600 text-blue-100';
        case 'Vận dụng': return 'bg-yellow-600 text-yellow-100';
        case 'Vận dụng cao': return 'bg-red-600 text-red-100';
        default: return 'bg-gray-600 text-gray-100';
    }
};


const ReviewView: React.FC<ReviewViewProps> = ({ attempt, questions, setView }) => {
  const sectionsForReview = useMemo(() => {
    const questionMap = new Map(questions.map(q => [q.id, q]));
    let flatQuestionIndex = 0;

    const sections = attempt.sections || [{ id: 'legacy', title: 'Câu hỏi', description: '', questionIds: (attempt as any).questionIds || [] }];

    return sections.map(section => {
      const sectionQuestions: QuestionWithReviewInfo[] = [];
      section.questionIds.forEach(id => {
        const q = questionMap.get(id);
        if (q) {
          const userAnswer = attempt.userAnswers[flatQuestionIndex];
// FIX: The compiler incorrectly infers `q` as `unknown`. Casting to `Question` allows safe access to its properties.
          const typedQuestion = q as Question;
          const maxPoints = attempt.questionPoints[typedQuestion.id] || 0;
          const userScore = calculateScore(typedQuestion, userAnswer, maxPoints);
          sectionQuestions.push({ ...typedQuestion, userAnswer, userScore, maxPoints });
        }
        flatQuestionIndex++;
      });
      return {
        title: section.title,
        description: section.description,
        questions: sectionQuestions,
      };
    });
  }, [attempt, questions]);

  const renderSubQuestionReview = (subQ: SubQuestion, subUserAnswer: any, subIndex: number) => {
    const earnedPoints = getSubQuestionScore(subQ, subUserAnswer);
    const isCompletelyCorrect = earnedPoints === subQ.points && subQ.points > 0;
    const isIncorrect = earnedPoints === 0 && subUserAnswer !== null && subUserAnswer !== undefined;
    
    return (
      <div className="bg-gray-700/50 p-3 rounded-lg">
        <div className="flex justify-between items-baseline mb-2">
            <div className="font-semibold text-sm">Câu hỏi con {subIndex + 1}: <MathRenderer text={subQ.questionText} /></div>
             <div className="flex items-center gap-2 shrink-0 ml-2">
                <span className={`px-1.5 py-0.5 text-xs font-semibold rounded ${getDifficultyClass(subQ.difficulty)}`}>{subQ.difficulty}</span>
                <span className={`font-bold text-sm ${isCompletelyCorrect ? 'text-green-400' : isIncorrect ? 'text-red-400' : 'text-gray-400'}`}>{earnedPoints.toFixed(2)} / {subQ.points.toFixed(2)}đ</span>
            </div>
        </div>

        {(() => {
          switch (subQ.type) {
            case 'multiple_choice':
              return (
                <div className="space-y-2">
                  {subQ.answers.map((answer, index) => {
                    const isUserAnswer = subUserAnswer === index;
                    const isCorrectAnswer = subQ.correctAnswerIndex === index;
                    let className = "w-full text-left p-2 rounded-md text-sm border-2 border-gray-600 flex items-center gap-2";
                    if (isCorrectAnswer) className += " bg-green-500/30 border-green-500";
                    if (isUserAnswer && !isCorrectAnswer) className += " bg-red-500/30 border-red-500 line-through";
                    return <div key={index} className={className}><span className="font-mono mr-1">{String.fromCharCode(65 + index)}.</span> <MathRenderer text={answer.text} /></div>
                  })}
                </div>
              );
            case 'multiple_select':
              return (
                <div className="space-y-3">
                  {subQ.answers.map((answer, i) => {
                    const isSelected = subUserAnswer?.includes(i);
                    const isCorrectChoice = subQ.correctAnswerIndices.includes(i);
                    let className = "w-full text-left p-2 rounded-md border-2 border-gray-600 flex items-center gap-3 text-sm";
                    if (isCorrectChoice) className += " bg-green-500/30 border-green-500";
                    if (isSelected && !isCorrectChoice) className += " bg-red-500/30 border-red-500";
                    return <label key={i} className={className}><input type="checkbox" checked={isSelected || false} readOnly disabled className="h-4 w-4 shrink-0" /> <MathRenderer text={answer.text} /></label>
                  })}
                </div>
              );
            case 'true_false':
              return (
                <div className="flex gap-4">
                  <p className={`p-2 rounded-md text-sm ${subQ.correctAnswer ? 'bg-green-500/30' : ''}`}>Đúng</p>
                  <p className={`p-2 rounded-md text-sm ${!subQ.correctAnswer ? 'bg-green-500/30' : ''}`}>Sai</p>
                  <p className="flex-grow text-right text-sm">Bạn chọn: <span className={isCompletelyCorrect ? 'text-green-400' : 'text-red-400'}>{subUserAnswer === null ? 'Chưa trả lời' : (subUserAnswer ? 'Đúng' : 'Sai')}</span></p>
                </div>
              );
            case 'fill_in_blank':
              return (
                <div className="text-sm">
                  <p>Đáp án của bạn: <span className={isCompletelyCorrect ? 'text-green-400' : 'text-red-400'}>{subUserAnswer || '(bỏ trống)'}</span></p>
                  <p>Đáp án đúng: <span className="text-green-400">{subQ.correctAnswers[0].join(' hoặc ')}</span></p>
                </div>
              );
            default: return null;
          }
        })()}
        {subQ.explanation && (
          <div className="mt-3 pt-2 border-t border-gray-600">
              <h5 className="font-semibold text-yellow-400 text-xs">Lời giải câu con</h5>
              <div className="mt-1 text-gray-300 text-sm"><MathRenderer text={subQ.explanation} /></div>
          </div>
        )}
      </div>
    );
  };

  const renderQuestionReview = (q: QuestionWithReviewInfo, index: number) => {
    const { userAnswer, userScore, maxPoints } = q;

    const titleColor = userScore === maxPoints ? 'border-green-500' 
                   : userScore > 0 ? 'border-yellow-500' 
                   : 'border-red-500';

    return (
      <div key={q.id} className={`bg-gray-800 p-6 rounded-lg shadow-xl border-l-4 ${titleColor}`}>
        <div className="flex justify-between items-baseline">
            <h3 className="font-semibold text-lg text-indigo-400">Câu {index + 1}</h3>
            <span className={`font-bold ${titleColor.replace('border', 'text')}`}>{userScore.toFixed(2)} / {maxPoints.toFixed(2)} điểm</span>
        </div>
        <div className="text-lg my-4">
             <MathRenderer text={q.questionText} />
        </div>
        {q.imageUrl && <img src={q.imageUrl} alt="Hình ảnh câu hỏi" className="max-w-xs mx-auto rounded-md mb-4" />}

        <div className="space-y-4 bg-gray-900/50 p-4 rounded-md">
            {q.type === 'multiple_choice' && (
                <div className="space-y-3">
                    {q.answers.map((answer, i) => {
                        const isUserAnswer = userAnswer === i;
                        const isCorrectAnswer = q.correctAnswerIndex === i;
                        let className = "w-full text-left p-3 rounded-md border-2 border-gray-600 flex items-center gap-2";
                        if (isCorrectAnswer) className += " bg-green-500/30 border-green-500";
                        if (isUserAnswer && !isCorrectAnswer) className += " bg-red-500/30 border-red-500 line-through";
                        return <div key={i} className={className}><span className="font-mono mr-1">{String.fromCharCode(65 + i)}.</span> <MathRenderer text={answer.text} /></div>;
                    })}
                </div>
            )}
            {q.type === 'multiple_select' && (
                 <div className="space-y-3">
                    {q.answers.map((answer, i) => {
                        const isSelected = userAnswer?.includes(i);
                        const isCorrect = q.correctAnswerIndices.includes(i);
                        let className = "w-full text-left p-3 rounded-md border-2 border-gray-600 flex items-center gap-3";
                        if (isCorrect) className += " bg-green-500/30 border-green-500";
                        if (isSelected && !isCorrect) className += " bg-red-500/30 border-red-500";
                        return <label key={i} className={className}><input type="checkbox" checked={isSelected || false} readOnly disabled className="h-5 w-5 shrink-0"/> <MathRenderer text={answer.text} /></label>
                    })}
                </div>
            )}
            {q.type === 'true_false' && (
                <div className="flex flex-col gap-2">
                    <p>Đáp án đúng: <span className="font-bold text-green-400">{q.correctAnswer ? 'Đúng' : 'Sai'}</span></p>
                    <p>Bạn đã chọn: <span className={`font-bold ${userScore > 0 ? 'text-green-400' : 'text-red-400'}`}>{userAnswer === null ? 'Chưa trả lời' : (userAnswer ? 'Đúng' : 'Sai')}</span></p>
                </div>
            )}
            {q.type === 'true_false_multi' && (
                <div className="space-y-3">
                    {q.statements.map((stmt, i) => (
                        <div key={i} className="p-3 bg-gray-700/50 rounded-md">
                            <MathRenderer text={stmt} />
                            <p className="text-sm">Đáp án đúng: <span className="font-bold text-green-400">{q.correctAnswers[i] ? 'Đúng' : 'Sai'}</span></p>
                            <p className="text-sm">Bạn đã chọn: <span className={`font-bold ${q.correctAnswers[i] === userAnswer?.[i] ? 'text-green-400' : 'text-red-400'}`}>{userAnswer?.[i] === null || userAnswer?.[i] === undefined ? 'Chưa trả lời' : (userAnswer[i] ? 'Đúng' : 'Sai')}</span></p>
                        </div>
                    ))}
                </div>
            )}
             {q.type === 'matching' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                    <div>
                        <h4 className="font-semibold mb-2">Đáp án của bạn</h4>
                        <ul>
                            {q.prompts.map((prompt, i) => {
                                const answerIndex = userAnswer?.[i];
                                const answerText = answerIndex !== undefined && answerIndex !== null ? q.answers[answerIndex] : '(chưa nối)';
                                return <li key={i} className="flex gap-2 items-center"><MathRenderer text={prompt} /> &rarr; <MathRenderer text={answerText} /></li>
                            })}
                        </ul>
                    </div>
                     <div>
                        <h4 className="font-semibold mb-2 text-green-400">Đáp án đúng</h4>
                         <ul>
                            {q.correctPairs.map((pair, i) => (
                                <li key={i} className="flex gap-2 items-center"><MathRenderer text={pair.prompt} /> &rarr; <MathRenderer text={pair.answer} /></li>
                            ))}
                        </ul>
                    </div>
                </div>
            )}
            {q.type === 'fill_in_blank' && (
                 <div className="text-sm">
                    <p>Đáp án của bạn: <span className={userScore > 0 ? 'text-green-400' : 'text-red-400'}>{userAnswer?.[0] || '(bỏ trống)'}</span></p>
                    <p>Đáp án đúng: <span className="text-green-400">{q.correctAnswers[0].join(' hoặc ')}</span></p>
                 </div>
            )}
            {q.type === 'reading_comprehension' && (
                <div className="space-y-4">
                    {q.subQuestions.map((subQ, subIndex) => 
                        renderSubQuestionReview(subQ, userAnswer?.[subIndex], subIndex)
                    )}
                </div>
            )}

        </div>
        
        {q.explanation && (
            <div className="mt-4 p-4 bg-gray-900 rounded-md border-l-4 border-yellow-500">
                <h4 className="font-bold text-yellow-400">Lời giải (chung)</h4>
                <div className="mt-2 text-gray-300"><MathRenderer text={q.explanation} /></div>
            </div>
        )}
      </div>
    );
  };
  
  const scoreRatio = attempt.totalPoints > 0 ? attempt.score / attempt.totalPoints : 0;
  const scoreColor = scoreRatio >= 0.8 ? 'text-green-400' 
                   : scoreRatio >= 0.5 ? 'text-yellow-400' 
                   : 'text-red-400';

  return (
    <div className="space-y-8">
      <div className="bg-gray-800 p-6 rounded-lg shadow-xl text-center">
        <h2 className="text-3xl font-bold mb-2">Kết quả: {attempt.quizName}</h2>
        <p className="text-sm text-gray-400">{new Date(attempt.date).toLocaleString('vi-VN')}</p>
        <p className={`text-5xl font-bold my-4 ${scoreColor}`}>
          {attempt.score.toFixed(2)} / {attempt.totalPoints.toFixed(2)}
        </p>
        <button onClick={() => setView('profile')} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-6 rounded-md">
            Trở về Hồ sơ
        </button>
      </div>

      {sectionsForReview.map((section, sectionIndex) => (
        <div key={sectionIndex} className="space-y-4">
            <div className="bg-gray-700 p-4 rounded-lg shadow-md">
                <h2 className="text-2xl font-bold text-indigo-300">{section.title}</h2>
                {section.description && <p className="text-gray-400 mt-1">{section.description}</p>}
            </div>
            {section.questions.map((q, index) => renderQuestionReview(q, index))}
        </div>
       ))}

       <div className="text-center mt-8">
            <button onClick={() => setView('profile')} className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-6 rounded-md">
                Trở về Hồ sơ
            </button>
        </div>
    </div>
  );
};

export default ReviewView;