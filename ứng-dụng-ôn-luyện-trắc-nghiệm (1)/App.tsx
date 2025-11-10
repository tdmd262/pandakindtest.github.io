

import React, { useState, useEffect, useRef } from 'react';
import { Question, Subject, Exam, QuizAttempt, View, Lesson, PracticeTarget, ExamSection, Selection, Deck, Card } from './types';
import Header from './components/Header';
import AddQuestionsView from './components/AddQuestionsView';
import PracticeView from './components/PracticeView';
import CreateExamView from './components/CreateExamView';
import ProfileView from './components/ProfileView';
import TakeExamView from './components/TakeExamView';
import ReviewView from './components/ReviewView';
import GoogleConfigModal from './components/GoogleConfigModal';
import ConfirmationModal from './components/ConfirmationModal';
import QuestionBankView from './components/QuestionBankView';
// FIX: Correctly import AnkiView as a default export.
import AnkiView from './components/AnkiView';
import { useGoogleSync } from './hooks/useGoogleSync';
import { useAppData, AppState } from './hooks/useAppData';
import { CURRENT_DATA_VERSION, runMigrations, VersionedData } from './data/migrations';

const PasswordPromptModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (password: string) => boolean;
}> = ({ isOpen, onClose, onSubmit }) => {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => {
        inputRef.current?.focus();
      }, 100);
      setPassword(''); // Reset on open
      setError(''); // Reset error on open
    }
  }, [isOpen]);
  
  if (!isOpen) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmit(password)) {
        setError('Mật khẩu không chính xác. Vui lòng thử lại.');
        inputRef.current?.select();
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-75 flex items-center justify-center z-50 p-4">
      <form onSubmit={handleSubmit} className="bg-gray-800 rounded-lg p-6 w-full max-w-sm shadow-xl space-y-4">
        <h3 className="text-xl font-bold">Yêu cầu Mật khẩu</h3>
        <p className="text-sm text-gray-400">Đề thi này được bảo vệ. Vui lòng nhập mật khẩu để tiếp tục.</p>
        <div>
          <label htmlFor="exam-password-prompt" className="sr-only">Mật khẩu</label>
          <input
            ref={inputRef}
            id="exam-password-prompt"
            type="password"
            value={password}
            onChange={(e) => {
                setPassword(e.target.value);
                if (error) setError('');
            }}
            className={`w-full bg-gray-700 border rounded-md px-3 py-2 text-gray-200 ${error ? 'border-red-500' : 'border-gray-600'}`}
            required
            aria-invalid={!!error}
            aria-describedby={error ? "password-error" : undefined}
          />
          {error && <p id="password-error" className="text-red-400 text-sm mt-2">{error}</p>}
        </div>
        <div className="flex justify-end gap-3 pt-4 border-t border-gray-700">
          <button type="button" onClick={onClose} className="bg-gray-600 hover:bg-gray-700 text-white font-bold py-2 px-4 rounded-md">
            Hủy
          </button>
          <button type="submit" className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold py-2 px-4 rounded-md">
            Vào thi
          </button>
        </div>
      </form>
    </div>
  );
};

const App: React.FC = () => {
  const [view, setView] = useState<View>('practice');
  const [activePractice, setActivePractice] = useState<PracticeTarget | null>(null);
  const [takingExam, setTakingExam] = useState<Exam | null>(null);
  const [reviewingAttempt, setReviewingAttempt] = useState<QuizAttempt | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);
  const [confirmationState, setConfirmationState] = useState<{
    isOpen: boolean;
    title: string;
    message: React.ReactNode;
    onConfirm: () => void;
    confirmText?: string;
    confirmColor?: string;
    cancelText?: string;
  } | null>(null);
  const [examForPassword, setExamForPassword] = useState<Exam | null>(null);
  const [forceSubmit, setForceSubmit] = useState(false);

  const {
      isDataLoaded, appState, lastModified, setData,
      addSubject, addLesson, addQuestion, addBulkQuestions, addExam, addAttemptToHistory, addCard, addDeck, updateCard, updateCards, deleteCard, deleteCards, updateDeck, deleteDeck, importAnkiData,
      updateQuestionLesson, updateQuestion, deleteSubject, deleteLesson, deleteQuestion, deleteMultipleItems, moveMultipleItems, forceSave
  } = useAppData();

  const { isEnabled: syncEnabled, isLoggedIn, userProfile, syncStatus, isReady, login, logout, downloadData, uploadData, initError, retryInit } = useGoogleSync();
  const isInitialSyncDone = useRef(false);

  useEffect(() => {
    if (isLoggedIn && isDataLoaded && !isInitialSyncDone.current) {
      isInitialSyncDone.current = true;
      const syncInitialData = async () => {
        const cloudVersionedData = await downloadData();
        const localVersionedData: VersionedData = {
          version: CURRENT_DATA_VERSION,
          lastModified: lastModified,
          data: appState
        };

        if (cloudVersionedData) {
            const cloudTimestamp = new Date(cloudVersionedData.lastModified || 0).getTime();
            const localTimestamp = new Date(localVersionedData.lastModified || 0).getTime();

            if (cloudTimestamp > localTimestamp + 1000) { // Add 1s buffer
                if (window.confirm("Dữ liệu trên Google Drive mới hơn. Bạn có muốn tải về và ghi đè dữ liệu hiện tại không?")) {
                    const migratedCloudData = runMigrations(cloudVersionedData);
                    setData(migratedCloudData.data as AppState, migratedCloudData.lastModified!);
                    alert("Đồng bộ hóa thành công!");
                }
            } else if (localTimestamp > cloudTimestamp + 1000) {
                 await uploadData(localVersionedData);
            }
        } else if (localVersionedData.lastModified) { // Only upload if there's local data
            await uploadData(localVersionedData);
        }
      };
      syncInitialData();
    }
  }, [isLoggedIn, isDataLoaded, downloadData, setData, appState, lastModified, uploadData]);
  
  const handleSaveConfig = (clientId: string) => {
    if (clientId && clientId.endsWith('.apps.googleusercontent.com')) {
        localStorage.setItem('google_client_id', clientId);
        forceSave({ state: appState, lastModified }); // Pass the current state directly
        alert('Đã lưu Client ID. Ứng dụng sẽ được tải lại để áp dụng thay đổi.');
        window.location.reload();
    } else {
        alert('Client ID không hợp lệ. Vui lòng kiểm tra lại.');
    }
  };
  
  const requestConfirmation = (
    title: string, 
    message: React.ReactNode, 
    onConfirm: () => void,
    options?: { confirmText?: string; confirmColor?: string; cancelText?: string; }
  ) => {
    setConfirmationState({ isOpen: true, title, message, onConfirm, ...options });
  };

  const closeConfirmation = () => {
    setConfirmationState(null);
  };

  const handleConfirm = () => {
    if (confirmationState) {
        confirmationState.onConfirm();
    }
    closeConfirmation();
  };
  
  const handleSetView = (newView: View) => {
    if (view === 'take_exam' && newView !== view) {
        requestConfirmation(
            'Xác nhận Nộp bài',
            (
                <>
                    <p>Bạn đang trong quá trình làm bài thi tính giờ.</p>
                    <p className="mt-2">Nếu bạn rời khỏi trang này, bài thi sẽ được nộp tự động. Bạn có muốn nộp bài và thoát không?</p>
                </>
            ),
            () => {
                setForceSubmit(true);
            },
            {
                confirmText: 'Nộp bài & Thoát',
                confirmColor: 'bg-red-600 hover:bg-red-700',
                cancelText: 'Tiếp tục làm bài'
            }
        );
    } else {
        setView(newView);
    }
  };

  const startExam = (exam: Exam) => {
    if (exam.password) {
        setExamForPassword(exam);
    } else {
        setActivePractice(null);
        setTakingExam(exam);
        setView('take_exam');
    }
  };

  const startPractice = (target: PracticeTarget) => {
    setActivePractice(target);
    setView('practice_session');
  };

  const handleFinishAttempt = (attemptData: Omit<QuizAttempt, 'id'>) => {
    const newAttempt = addAttemptToHistory(attemptData);
    setActivePractice(null);
    setTakingExam(null);
    setReviewingAttempt(newAttempt);
    setView('review');
    if (forceSubmit) {
        setForceSubmit(false);
    }
  };

  const handleStartReview = (attempt: QuizAttempt) => {
    setReviewingAttempt(attempt);
    setView('review');
  };

  const generatePracticeExam = (): Exam | null => {
    if (!activePractice) return null;
    
    let practiceQuestions: Question[] = [];
    let practiceName = '';
    let sectionTitle = 'Câu hỏi luyện tập';

    if (activePractice.type === 'lesson') {
      const { data: lesson, subjectName } = activePractice;
      practiceName = `Luyện tập: ${subjectName} - ${lesson.name}`;
      sectionTitle = `Bài ${lesson.name}`;
      practiceQuestions = appState.questions.filter(q => q.lessonId === lesson.id);
    }
    
    if (activePractice.type === 'subject') {
      const { data: subject } = activePractice;
      const subjectLessonIds = appState.lessons.filter(l => l.subjectId === subject.id).map(l => l.id);
      practiceName = `Luyện tập: Toàn bộ môn ${subject.name}`;
      sectionTitle = `Toàn bộ môn ${subject.name}`;
      practiceQuestions = appState.questions.filter(q => subjectLessonIds.includes(q.lessonId));
    }

    if (practiceQuestions.length > 0) {
      const questionIds = practiceQuestions.map(q => q.id);
      const questionPoints = practiceQuestions.reduce((acc, q) => {
        acc[q.id] = q.points;
        return acc;
      }, {} as Record<string, number>);

      const section: ExamSection = {
        id: `practice-section-${Date.now()}`,
        title: sectionTitle,
        description: 'Các câu hỏi trong phần luyện tập này.',
        questionIds: questionIds,
      };

      return {
        id: `practice-${Date.now()}`,
        name: practiceName,
        sections: [section],
        questionPoints,
        timeLimitMinutes: 0
      };
    }
    
    return null;
  };

  const renderView = () => {
    switch (view) {
      case 'practice':
        return <PracticeView subjects={appState.subjects} lessons={appState.lessons} questions={appState.questions} startPractice={startPractice} exams={appState.exams} startExam={startExam} updateQuestionLesson={updateQuestionLesson} updateQuestion={updateQuestion} deleteSubject={deleteSubject} deleteLesson={deleteLesson} deleteQuestion={deleteQuestion} deleteMultipleItems={deleteMultipleItems} moveMultipleItems={moveMultipleItems} requestConfirmation={requestConfirmation} />;
      case 'practice_session':
        const practiceExam = generatePracticeExam();
        if (practiceExam && practiceExam.sections.flatMap(s => s.questionIds).length > 0) {
          return <TakeExamView exam={practiceExam} questions={appState.questions} onFinish={handleFinishAttempt} isPractice={true} forceSubmit={false} />;
        }
        alert('Không có câu hỏi nào để luyện tập trong mục này.');
        setView('practice');
        return null;
      case 'add_questions':
        return <AddQuestionsView subjects={appState.subjects} lessons={appState.lessons} questions={appState.questions} addSubject={addSubject} addLesson={addLesson} addQuestion={addQuestion} addBulkQuestions={addBulkQuestions} updateQuestionLesson={updateQuestionLesson} deleteQuestion={deleteQuestion} />;
      case 'question_bank':
        return <QuestionBankView questions={appState.questions} subjects={appState.subjects} lessons={appState.lessons} updateQuestion={updateQuestion} deleteQuestion={deleteQuestion} requestConfirmation={requestConfirmation} />;
      case 'anki':
        return <AnkiView decks={appState.decks} cards={appState.cards} addCard={addCard} addDeck={addDeck} updateCard={updateCard} updateCards={updateCards} deleteCard={deleteCard} deleteCards={deleteCards} updateDeck={updateDeck} deleteDeck={deleteDeck} importAnkiData={importAnkiData} requestConfirmation={requestConfirmation} />;
      case 'create_exam':
        return <CreateExamView subjects={appState.subjects} lessons={appState.lessons} questions={appState.questions} addExam={addExam} setView={handleSetView} addQuestion={addQuestion} addLesson={addLesson} addBulkQuestions={addBulkQuestions} />;
      case 'profile':
        return <ProfileView history={appState.history} onReview={handleStartReview} isLoggedIn={isLoggedIn} userProfile={userProfile} syncStatus={syncStatus} syncEnabled={syncEnabled} onConfigureSync={() => setIsConfigModalOpen(true)} />;
      case 'take_exam':
        if (takingExam) {
          return <TakeExamView exam={takingExam} questions={appState.questions} onFinish={handleFinishAttempt} isPractice={false} forceSubmit={forceSubmit} />;
        }
        alert('Lỗi: Không tìm thấy đề thi để bắt đầu.');
        setView('practice');
        return null;
      case 'review':
        if (reviewingAttempt) {
            return <ReviewView attempt={reviewingAttempt} questions={appState.questions} setView={handleSetView} />;
        }
        setView('profile');
        return null;
      default:
        return <PracticeView subjects={appState.subjects} lessons={appState.lessons} questions={appState.questions} startPractice={startPractice} exams={appState.exams} startExam={startExam} updateQuestionLesson={updateQuestionLesson} updateQuestion={updateQuestion} deleteSubject={deleteSubject} deleteLesson={deleteLesson} deleteQuestion={deleteQuestion} deleteMultipleItems={deleteMultipleItems} moveMultipleItems={moveMultipleItems} requestConfirmation={requestConfirmation}/>;
    }
  };
  
  if (!isDataLoaded) {
      return (
          <div className="flex justify-center items-center h-screen bg-gray-900 text-white">
              <div className="text-center">
                  <svg className="animate-spin h-10 w-10 text-indigo-400 mx-auto mb-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                  </svg>
                  <p>Đang tải dữ liệu...</p>
              </div>
          </div>
      );
  }

  return (
    <div className="min-h-screen bg-gray-900 text-gray-100 flex flex-col">
      <Header 
        setView={handleSetView} 
        currentView={view} 
        isLoggedIn={isLoggedIn}
        userProfile={userProfile}
        onLogin={login}
        onLogout={logout}
        syncEnabled={syncEnabled}
        isReady={isReady}
        initError={initError}
        onRetryInit={retryInit}
      />
      <main className="flex-grow p-4 md:p-8">
        <div className="max-w-7xl mx-auto">
          {renderView()}
        </div>
      </main>
      <footer className="bg-gray-800 text-center p-4 text-sm text-gray-400">
        Tạo bởi Gemini
      </footer>
      <GoogleConfigModal 
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        onSave={handleSaveConfig}
      />
      <ConfirmationModal
        isOpen={confirmationState?.isOpen || false}
        title={confirmationState?.title || ''}
        message={confirmationState?.message || ''}
        onConfirm={handleConfirm}
        onClose={closeConfirmation}
        confirmText={confirmationState?.confirmText}
        confirmColor={confirmationState?.confirmColor}
        cancelText={confirmationState?.cancelText}
      />
      <PasswordPromptModal
        isOpen={!!examForPassword}
        onClose={() => setExamForPassword(null)}
        onSubmit={(password) => {
          if (examForPassword && password === examForPassword.password) {
            setActivePractice(null);
            setTakingExam(examForPassword);
            setView('take_exam');
            setExamForPassword(null);
            return true;
          } else {
            return false;
          }
        }}
      />
    </div>
  );
};

export default App;