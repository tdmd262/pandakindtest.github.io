import { useState, useEffect, useCallback } from 'react';
import { produce } from 'immer';
import { Subject, Lesson, Question, Exam, QuizAttempt, Selection, Deck, Card, DeckOptions } from '../types';
import { runMigrations, CURRENT_DATA_VERSION, VersionedData, AppDataV0 } from '../data/migrations';

const APP_DATA_KEY = 'quizmaster_app_data';

export interface AppState {
  subjects: Subject[];
  lessons: Lesson[];
  questions: Question[];
  exams: Exam[];
  history: QuizAttempt[];
  decks: Deck[];
  cards: Card[];
}

export interface AppDataContainer {
    state: AppState;
    lastModified: string | null;
}

const useDebouncedEffect = (effect: () => void, deps: readonly any[], delay: number) => {
    useEffect(() => {
        const handler = setTimeout(() => effect(), delay);
        return () => clearTimeout(handler);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [...deps, delay]);
};

export const DEFAULT_DECK_OPTIONS: DeckOptions = {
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


function loadAndMigrateData(): AppDataContainer {
  const storedDataStr = localStorage.getItem(APP_DATA_KEY);
  if (storedDataStr) {
    try {
      const parsed = JSON.parse(storedDataStr);
      if (parsed && typeof parsed === 'object' && 'version' in parsed && 'data' in parsed) {
          const migrated = runMigrations(parsed as VersionedData);
          localStorage.setItem(APP_DATA_KEY, JSON.stringify(migrated));
          return {
              state: migrated.data as AppState,
              lastModified: migrated.lastModified || new Date().toISOString()
          };
      }
    } catch (e) {
      console.error("Failed to parse stored data, attempting recovery...", e);
    }
  }

  // Legacy recovery from multiple keys
  try {
    const oldSubjects = JSON.parse(localStorage.getItem('quiz_subjects') || 'null');
    if (oldSubjects) {
        console.log("Found legacy data format. Starting migration process...");
        const consolidatedData: VersionedData = {
            version: 0,
            lastModified: new Date().toISOString(),
            data: {
              subjects: oldSubjects || [],
              lessons: JSON.parse(localStorage.getItem('quiz_lessons') || '[]'),
              questions: JSON.parse(localStorage.getItem('quiz_questions') || '[]'),
              exams: JSON.parse(localStorage.getItem('quiz_exams') || '[]'),
              history: JSON.parse(localStorage.getItem('quiz_history') || '[]'),
            }
        };
        const migrated = runMigrations(consolidatedData);
        localStorage.setItem(APP_DATA_KEY, JSON.stringify(migrated));
        ['quiz_subjects', 'quiz_lessons', 'quiz_questions', 'quiz_exams', 'quiz_history'].forEach(key => localStorage.removeItem(key));
        console.log("Migration successful.");
        return { state: migrated.data as AppState, lastModified: migrated.lastModified };
    }
  } catch(e) {
      console.error("Error migrating from legacy data format.", e);
  }

  // No data found, return initial state
  return {
      state: { 
        subjects: [], lessons: [], questions: [], exams: [], history: [], 
        decks: [], 
        cards: []
      },
      lastModified: null
  };
}

const isQuestionInUse = (questionId: string, exams: Exam[]): boolean => {
    return exams.some(exam => exam.sections.some(section => section.questionIds.includes(questionId)));
};


export const useAppData = () => {
    const [appData, setAppData] = useState<AppDataContainer>({ state: { subjects: [], lessons: [], questions: [], exams: [], history: [], decks: [], cards: [] }, lastModified: null });
    const [isDataLoaded, setIsDataLoaded] = useState(false);

    useEffect(() => {
        const data = loadAndMigrateData();
        setAppData(data);
        setIsDataLoaded(true);
    }, []);

    const forceSave = useCallback((dataToSave: AppDataContainer) => {
        if (isDataLoaded) {
            const versionedData: VersionedData = {
                version: CURRENT_DATA_VERSION,
                lastModified: dataToSave.lastModified,
                data: dataToSave.state as AppDataV0,
            };
            localStorage.setItem(APP_DATA_KEY, JSON.stringify(versionedData));
        }
    }, [isDataLoaded]);

    useDebouncedEffect(() => {
        forceSave(appData);
    }, [appData, forceSave], 1500);

    const updateState = useCallback((updater: (draft: AppState) => void) => {
        setAppData(currentData => produce(currentData, draft => {
            updater(draft.state);
            draft.lastModified = new Date().toISOString();
        }));
    }, []);

    const addSubject = useCallback((name: string) => {
        let newSubject: Subject | null = null;
        updateState(draft => {
            if (name && !draft.subjects.some(s => s.name.toLowerCase() === name.toLowerCase())) {
                newSubject = { id: Date.now().toString(), name };
                draft.subjects.push(newSubject);
            }
        });
        return newSubject;
    }, [updateState]);

    const addLesson = useCallback((name: string, subjectId: string) => {
        let newLesson: Lesson | null = null;
        updateState(draft => {
             if (name && subjectId && !draft.lessons.some(l => l.name.toLowerCase() === name.toLowerCase() && l.subjectId === subjectId)) {
                newLesson = { id: Date.now().toString(), name, subjectId };
                draft.lessons.push(newLesson);
            }
        });
        return newLesson;
    }, [updateState]);

    const addQuestion = useCallback((question: Omit<Question, 'id'>): Question => {
        const newQuestion: Question = { ...question, id: Date.now().toString() + Math.random() } as Question;
        updateState(draft => {
            draft.questions.push(newQuestion);
        });
        return newQuestion;
    }, [updateState]);

    const addBulkQuestions = useCallback((newQuestions: Omit<Question, 'id'>[]): Question[] => {
        const fullQuestions: Question[] = newQuestions.map(q => ({...q, id: Date.now().toString() + Math.random()} as Question));
        updateState(draft => {
            draft.questions.push(...fullQuestions);
        });
        return fullQuestions;
    }, [updateState]);

    const addExam = useCallback((exam: Omit<Exam, 'id'>) => {
        const newExam: Exam = { ...exam, id: Date.now().toString() };
        updateState(draft => {
            draft.exams.push(newExam);
        });
    }, [updateState]);

    const addAttemptToHistory = useCallback((attempt: Omit<QuizAttempt, 'id'>) => {
        const newAttempt: QuizAttempt = { ...attempt, id: Date.now().toString() };
        updateState(draft => {
            draft.history.unshift(newAttempt);
        });
        return newAttempt;
    }, [updateState]);

    const addCard = useCallback((cardData: Omit<Card, 'id' | 'dueDate' | 'interval' | 'easeFactor' | 'reps' | 'createdAt' | 'updatedAt' | 'suspended'>) => {
        const now = new Date().toISOString();
        const newCard: Card = {
            id: Date.now().toString() + Math.random(),
            ...cardData,
            dueDate: now,
            interval: 0,
            easeFactor: 2.5,
            reps: 0,
            tags: cardData.tags && cardData.tags.length > 0 ? cardData.tags : undefined,
            suspended: false,
            createdAt: now,
            updatedAt: now,
        };
        updateState(draft => {
            draft.cards.push(newCard);
        });
        return newCard;
    }, [updateState]);
    
    const addDeck = useCallback((deckData: { name: string; parentId?: string; }): Deck | null => {
        const { name, parentId } = deckData;
        if (!name.trim()) {
            alert('Tên bộ thẻ không được để trống.');
            return null;
        }

        const trimmedName = name.trim();
        // Use the current state directly from the hook's state variable for synchronous validation.
        const nameExists = appData.state.decks.some(d => 
            d.name.toLowerCase() === trimmedName.toLowerCase() && 
            d.parentId === (parentId || undefined)
        );

        if (nameExists) {
            alert('Tên bộ thẻ đã tồn tại trong cùng cấp.');
            return null;
        }

        const newDeck: Deck = {
            id: Date.now().toString() + Math.random(),
            name: trimmedName,
            parentId: parentId || undefined,
        };
        
        updateState(draft => {
            draft.decks.push(newDeck);
        });

        // Return the newly created object immediately.
        return newDeck;
    }, [appData.state.decks, updateState]);

    const updateDeck = useCallback((updatedDeck: Deck) => {
        updateState(draft => {
            const index = draft.decks.findIndex(d => d.id === updatedDeck.id);
            if (index !== -1) {
                const existingOptions = draft.decks[index].options;
                if (!updatedDeck.options && existingOptions) {
                    draft.decks[index] = { ...updatedDeck, options: existingOptions };
                } else {
                    draft.decks[index] = updatedDeck;
                }
            }
        });
    }, [updateState]);

    const deleteDeck = useCallback((deckId: string) => {
        updateState(draft => {
            const descendantIds = new Set<string>();
            const queue = [deckId];
            descendantIds.add(deckId);
    
            let i = 0;
            while (i < queue.length) {
                const currentId = queue[i];
                i++;
                const children = draft.decks.filter(d => d.parentId === currentId);
                for (const child of children) {
                    if (!descendantIds.has(child.id)) {
                        descendantIds.add(child.id);
                        queue.push(child.id);
                    }
                }
            }
            
            draft.decks = draft.decks.filter(d => !descendantIds.has(d.id));
            draft.cards = draft.cards.filter(c => c.deckId && !descendantIds.has(c.deckId));
        });
    }, [updateState]);


    const updateCard = useCallback((updatedCard: Card) => {
        updateState(draft => {
            const index = draft.cards.findIndex(c => c.id === updatedCard.id);
            if (index !== -1) {
                const originalCard = draft.cards[index];
                draft.cards[index] = {
                    ...originalCard, // Preserve fields like createdAt
                    ...updatedCard,   // Apply updates
                    updatedAt: new Date().toISOString() // Set new updated timestamp
                };
            }
        });
    }, [updateState]);
    
    const updateCards = useCallback((cardIds: string[], newProps: Partial<Omit<Card, 'id' | 'createdAt'>>) => {
        updateState(draft => {
            const now = new Date().toISOString();
            const cardIdsSet = new Set(cardIds);
            draft.cards.forEach(card => {
                if (cardIdsSet.has(card.id)) {
                    Object.assign(card, newProps);
                    card.updatedAt = now;
                }
            });
        });
    }, [updateState]);

    const deleteCard = useCallback((cardId: string) => {
        updateState(draft => {
            draft.cards = draft.cards.filter(c => c.id !== cardId);
        });
    }, [updateState]);

    const deleteCards = useCallback((cardIds: string[]) => {
        updateState(draft => {
            const cardIdsSet = new Set(cardIds);
            draft.cards = draft.cards.filter(c => !cardIdsSet.has(c.id));
        });
    }, [updateState]);

    const importAnkiData = useCallback((data: { decks: Deck[], cards: Card[] }) => {
        updateState(draft => {
            draft.decks = data.decks;
            draft.cards = data.cards;
        });
    }, [updateState]);


    const updateQuestionLesson = useCallback((questionId: string, newLessonId: string) => {
        updateState(draft => {
            const q = draft.questions.find(q => q.id === questionId);
            if(q) q.lessonId = newLessonId;
        });
    }, [updateState]);
    
    const updateQuestion = useCallback((updatedQuestion: Question) => {
        updateState(draft => {
            const index = draft.questions.findIndex(q => q.id === updatedQuestion.id);
            if (index !== -1) {
                draft.questions[index] = updatedQuestion;
            }
        });
    }, [updateState]);

    const deleteSubject = useCallback((subjectId: string) => {
        updateState(draft => {
            const lessonIdsInSubject = draft.lessons.filter(l => l.subjectId === subjectId).map(l => l.id);
            const questionsInSubject = draft.questions.filter(q => lessonIdsInSubject.includes(q.lessonId));
    
            const usedQuestion = questionsInSubject.find(q => isQuestionInUse(q.id, draft.exams));
            if (usedQuestion) {
                alert(`Không thể xóa môn học vì một trong các câu hỏi của nó ("${usedQuestion.questionText.substring(0,50)}...") đang được sử dụng trong đề thi.`);
                return; // Abort
            }
    
            // Cascade delete
            draft.questions = draft.questions.filter(q => !lessonIdsInSubject.includes(q.lessonId));
            draft.lessons = draft.lessons.filter(l => l.subjectId !== subjectId);
            draft.subjects = draft.subjects.filter(s => s.id !== subjectId);
        });
    }, [updateState]);
    
    const deleteLesson = useCallback((lessonId: string) => {
        updateState(draft => {
            const questionsInLesson = draft.questions.filter(q => q.lessonId === lessonId);
            const usedQuestion = questionsInLesson.find(q => isQuestionInUse(q.id, draft.exams));
            if (usedQuestion) {
                alert(`Không thể xóa bài học vì câu hỏi "${usedQuestion.questionText.substring(0, 50)}..." đang được sử dụng trong đề thi.`);
                return; // Abort
            }
            
            // Cascade delete
            draft.questions = draft.questions.filter(q => q.lessonId !== lessonId);
            draft.lessons = draft.lessons.filter(l => l.id !== lessonId);
        });
    }, [updateState]);
    
    const deleteQuestion = useCallback((questionId: string) => {
        updateState(draft => {
            if (isQuestionInUse(questionId, draft.exams)) {
                alert('Không thể xóa câu hỏi đang được sử dụng trong một đề thi.');
                return;
            }
            draft.questions = draft.questions.filter(q => q.id !== questionId);
        });
    }, [updateState]);
    
    const deleteMultipleItems = useCallback((selection: Selection) => {
        updateState(draft => {
            // 1. Compile the full list of items to be deleted (including cascades)
            const finalLessonsToDelete = new Set(selection.lessons);
            const finalQuestionsToDelete = new Set(selection.questions);
            const finalSubjectsToDelete = new Set(selection.subjects);
    
            selection.subjects.forEach(subjectId => {
                draft.lessons.forEach(lesson => {
                    if (lesson.subjectId === subjectId) {
                        finalLessonsToDelete.add(lesson.id);
                    }
                });
            });
    
            finalLessonsToDelete.forEach(lessonId => {
                draft.questions.forEach(question => {
                    if (question.lessonId === lessonId) {
                        finalQuestionsToDelete.add(question.id);
                    }
                });
            });
    
            // 2. Check if any question to be deleted is in use
            for (const questionId of finalQuestionsToDelete) {
                if (isQuestionInUse(questionId, draft.exams)) {
                    const q = draft.questions.find(q => q.id === questionId);
                    alert(`Không thể thực hiện xóa hàng loạt vì câu hỏi "${q?.questionText.substring(0,50)}..." đang được sử dụng trong một đề thi.`);
                    return; // Abort entire operation
                }
            }
    
            // 3. Perform the deletion if all checks pass
            draft.questions = draft.questions.filter(q => !finalQuestionsToDelete.has(q.id));
            draft.lessons = draft.lessons.filter(l => !finalLessonsToDelete.has(l.id));
            draft.subjects = draft.subjects.filter(s => !finalSubjectsToDelete.has(s.id));
        });
    }, [updateState]);

    const moveMultipleItems = useCallback((selection: Selection, destinationId: string) => {
        updateState(draft => {
            const movingLessons = selection.lessons.length > 0 && selection.subjects.length === 0 && selection.questions.length === 0;
            const movingQuestions = selection.questions.length > 0 && selection.subjects.length === 0 && selection.lessons.length === 0;

            if (movingLessons) {
                // Moving lessons to a new subject
                selection.lessons.forEach(lessonId => {
                    const lesson = draft.lessons.find(l => l.id === lessonId);
                    if (lesson) {
                        const isDuplicateName = draft.lessons.some(l => 
                            l.subjectId === destinationId && 
                            l.id !== lessonId &&
                            l.name.toLowerCase() === lesson.name.toLowerCase()
                        );
                        if (isDuplicateName) {
                            // In a real app, throw an error to be caught by the UI.
                            // Here, we'll just skip the move for the duplicate.
                            console.warn(`Could not move lesson "${lesson.name}" as a lesson with the same name already exists in the destination subject.`);
                        } else {
                            lesson.subjectId = destinationId;
                        }
                    }
                });
            } else if (movingQuestions) {
                // Moving questions to a new lesson
                selection.questions.forEach(questionId => {
                    const question = draft.questions.find(q => q.id === questionId);
                    if (question) {
                        question.lessonId = destinationId;
                    }
                });
            }
        });
    }, [updateState]);

    const setData = useCallback((newState: AppState, newLastModified: string) => {
        setAppData({ state: newState, lastModified: newLastModified });
    }, []);

    return {
        appState: appData.state,
        lastModified: appData.lastModified,
        isDataLoaded,
        setData,
        addSubject,
        addLesson,
        addQuestion,
        addBulkQuestions,
        addExam,
        addAttemptToHistory,
        addCard,
        addDeck,
        updateDeck,
        deleteDeck,
        updateCard,
        updateCards,
        deleteCard,
        deleteCards,
        importAnkiData,
        updateQuestionLesson,
        updateQuestion,
        deleteSubject,
        deleteLesson,
        deleteQuestion,
        deleteMultipleItems,
        moveMultipleItems,
        forceSave,
    };
};