export interface Answer {
  text: string;
}

export type QuestionType =
  | 'multiple_choice'
  | 'multiple_select'
  | 'true_false'
  | 'true_false_multi'
  | 'matching'
  | 'fill_in_blank'
  | 'reading_comprehension';

interface BaseQuestion {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
}

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type MultipleChoiceQuestion = {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
  type: 'multiple_choice';
  answers: Answer[];
  correctAnswerIndex: number;
};

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type MultipleSelectQuestion = {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
  type: 'multiple_select';
  answers: Answer[];
  correctAnswerIndices: number[];
};

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type TrueFalseQuestion = {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
  type: 'true_false';
  correctAnswer: boolean; // true for 'Đúng', false for 'Sai'
};

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type TrueFalseMultiQuestion = {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
  type: 'true_false_multi';
  statements: string[]; // The list of statements to evaluate
  correctAnswers: boolean[]; // true/false for each statement
};

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type MatchingQuestion = {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
  type: 'matching';
  prompts: string[]; // Column A
  answers: string[]; // Column B
  correctPairs: { prompt: string; answer: string }[]; // The correct connections
};

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type FillInBlankQuestion = {
  id: string;
  lessonId: string;
  questionText: string;
  imageUrl?: string;
  explanation: string;
  difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
  points: number;
  type: 'fill_in_blank';
  // questionText contains placeholders like `[____]`
  correctAnswers: string[][]; // Array of arrays of possible correct answers for each blank.
};

// For Reading Comprehension, the sub-questions will be simpler types
// FIX: Redefined SubQuestion explicitly to ensure discriminated union type narrowing works correctly.
export type SubQuestion =
  | {
      type: 'multiple_choice';
      questionText: string;
      answers: Answer[];
      correctAnswerIndex: number;
      points: number;
      explanation: string;
      difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
    }
  | {
      type: 'multiple_select';
      questionText: string;
      answers: Answer[];
      correctAnswerIndices: number[];
      points: number;
      explanation: string;
      difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
    }
  | {
      type: 'true_false';
      questionText: string;
      correctAnswer: boolean;
      points: number;
      explanation: string;
      difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
    }
  | {
      type: 'fill_in_blank';
      questionText: string;
      correctAnswers: string[][];
      points: number;
      explanation: string;
      difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
    };

// FIX: Refactored question types to be explicit objects to fix discriminated union-related type errors.
export type ReadingComprehensionQuestion = {
    id: string;
    lessonId: string;
    questionText: string;
    imageUrl?: string;
    explanation: string;
    difficulty: 'Nhận biết' | 'Thông hiểu' | 'Vận dụng' | 'Vận dụng cao';
    points: number;
    type: 'reading_comprehension';
    // questionText is the passage
    subQuestions: SubQuestion[];
};

export type Question = 
  | MultipleChoiceQuestion 
  | MultipleSelectQuestion 
  | TrueFalseQuestion 
  | TrueFalseMultiQuestion
  | MatchingQuestion
  | FillInBlankQuestion
  | ReadingComprehensionQuestion;


export interface Subject {
  id: string;
  name: string;
}

export interface Lesson {
  id: string;
  name: string;
  subjectId: string;
}

export interface ExamSection {
  id: string;
  title: string;
  description: string;
  questionIds: string[];
  totalPoints?: number;
}

export interface Exam {
    id: string;
    name: string;
    sections: ExamSection[];
    questionPoints: Record<string, number>; // Map question ID to points
    timeLimitMinutes: number;
    password?: string;
}

export interface QuizAttempt {
  id:string;
  quizName: string;
  sections: ExamSection[];
  questionPoints: Record<string, number>;
  userAnswers: any[];
  score: number;
  totalPoints: number;
  date: string;
  isPractice: boolean;
}

export interface DeckOptions {
  newCardsPerDay: number;
  reviewsPerDay: number;
  learningSteps: string;
  graduatingInterval: number;
  easyInterval: number;
  relearningSteps: string;
  leechThreshold: number;
  leechAction: 'tag_only' | 'suspend';
  minimumInterval: number;
  newCardGatherOrder: string;
  newCardSortOrder: string;
  newCardOrder: 'mix' | 'new_first' | 'reviews_first';
  intradayLearningPriority: string;
  reviewSortOrder: string;
  fsrsEnabled: boolean;
  buryNewSiblings: boolean;
  buryReviewSiblings: boolean;
  buryInterdayLearningSiblings: boolean;
  autoplayAudio: boolean;
  skipQuestionOnReplay: boolean;
  maxAnswerSeconds: number;
  showAnswerTimer: boolean;
  stopTimerOnAnswer: boolean;
  autoAdvanceQuestionSeconds: number;
  autoAdvanceAnswerSeconds: number;
  waitForAudio: boolean;
  autoAdvanceQuestionAction: 'show_answer' | 'do_nothing';
  autoAdvanceAnswerAction: 'rate_good' | 'rate_easy' | 'bury';
  easyDaysEnabled: boolean;
  initialEase: number;
  easyBonus: number;
  intervalModifier: number;
  maxInterval: number;
  hardIntervalMultiplier: number;
  lapseIntervalMultiplier: number;
  customSchedulingEnabled: boolean;
}


export interface Deck {
  id: string;
  name: string;
  description?: string;
  parentId?: string;
  options?: DeckOptions;
}

export interface Card {
  id: string;
  deckId: string;
  cardType: 'basic' | 'pandakind' | 'english' | 'vocabulary';
  title?: string;
  front: string;
  back: string;
  imageUrl?: string;
  phonetic?: string;
  synonyms?: string;

  // Fields for 'vocabulary' card type
  vocabularyWord?: string;
  definition?: string;
  cloze?: string;
  example?: string;
  synonymsAntonyms?: string;
  audioUrl?: string; // Data URL for audio

  dueDate: string; // ISO string for next review date
  interval: number; // in days
  easeFactor: number; // Anki's E-Factor
  reps: number; // Repetitions count
  tags?: string[];
  suspended?: boolean;
  createdAt: string;
  updatedAt: string;
}

export type View = 'practice' | 'add_questions' | 'question_bank' | 'create_exam' | 'profile' | 'take_exam' | 'practice_session' | 'review' | 'anki';

export type PracticeTarget = 
  | { type: 'subject'; data: Subject }
  | { type: 'lesson'; data: Lesson; subjectName: string };

export interface UserProfile {
    name: string;
    email: string;
    picture: string;
}

export type Selection = {
  subjects: string[];
  lessons: string[];
  questions: string[];
  decks: string[];
  cards: string[];
};