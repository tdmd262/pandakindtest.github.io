import { produce } from 'immer';
import { Question, ReadingComprehensionQuestion } from '../types';

// The current version of the data structure.
// Increment this when making breaking changes to the data structure.
export const CURRENT_DATA_VERSION = 6;

export interface AppDataV0 {
  subjects: any[];
  lessons: any[];
  questions: any[];
  exams: any[];
  history: any[];
  decks?: any[];
  cards?: any[];
}

export interface VersionedData {
  version: number;
  lastModified: string | null;
  data: AppDataV0;
}

// MIGRATION_STEPS:
// The key is the version we are migrating TO.
// The function takes the `data` property of the previous version and returns the `data` for the new version.
const MIGRATION_STEPS: Record<number, (data: any) => any> = {
  // Migration from v0 (unstructured) to v1
  1: (data: AppDataV0) => {
    // This migration includes the logic that was previously in App.tsx's useEffect.
    // It ensures all questions have a `type` and `points`.
    const migratedData = produce(data, draft => {
      draft.questions = draft.questions.map((q: any) => {
        const newQ: any = { ...q };
        if (!newQ.type) {
          newQ.type = 'multiple_choice';
        }
        if (typeof newQ.points !== 'number') {
          newQ.points = 1;
        }
        // Ensure subquestions in reading comprehension also have points
        if (newQ.type === 'reading_comprehension' && Array.isArray(newQ.subQuestions)) {
            newQ.subQuestions = newQ.subQuestions.map((sq: any) => ({
                ...sq,
                points: typeof sq.points === 'number' ? sq.points : 1,
            }));
        }
        return newQ as Question;
      });
    });
    return migratedData;
  },
  // Migration from v1 to v2
  2: (data) => {
    // This migration adds an `explanation` field to all sub-questions within
    // a reading comprehension question to support individual explanations.
    return produce(data, draft => {
      draft.questions.forEach((q: Question) => {
        if (q.type === 'reading_comprehension') {
          q.subQuestions = q.subQuestions.map(sq => {
            if (typeof sq.explanation !== 'string') {
              return { ...sq, explanation: '' };
            }
            return sq;
          });
        }
      });
    });
  },
  // Migration from v2 to v3
  3: (data) => {
    // This migration converts flat `questionIds` in Exams and QuizAttempts
    // into a structured `sections` array for backward compatibility.
    return produce(data, draft => {
      // Migrate exams
      if (Array.isArray(draft.exams)) {
        draft.exams.forEach((exam: any) => {
          if (exam.questionIds && !exam.sections) {
            exam.sections = [{
              id: `migrated-section-${exam.id}`,
              title: 'Phần 1',
              description: '',
              questionIds: exam.questionIds,
            }];
            delete exam.questionIds;
          }
        });
      }
      // Migrate history (QuizAttempt)
      if (Array.isArray(draft.history)) {
        draft.history.forEach((attempt: any) => {
          if (attempt.questionIds && !attempt.sections) {
            attempt.sections = [{
              id: `migrated-section-${attempt.id}`,
              title: 'Phần 1',
              description: '',
              questionIds: attempt.questionIds,
            }];
            delete attempt.questionIds;
          }
        });
      }
    });
  },
  // Migration from v3 to v4
  4: (data) => {
    // This migration is for the addition of the optional `totalPoints` field to ExamSection.
    // As it's an optional field, no transformation of existing data is necessary.
    // This version bump ensures consistency.
    return data;
  },
  // Migration from v4 to v5
  5: (data) => {
    // This migration adds `decks` and `cards` for the new Anki feature.
    return produce(data, draft => {
      if (!Array.isArray(draft.decks)) {
        draft.decks = [];
      }
      if (!Array.isArray(draft.cards)) {
        draft.cards = [];
      }
    });
  },
  // Migration from v5 to v6
  6: (data) => {
    // This migration adds browser-related fields to cards.
    return produce(data, draft => {
        if (Array.isArray(draft.cards)) {
            draft.cards.forEach((card: any) => {
                if (!card.createdAt) {
                    // We can't know the real creation date, so we use a placeholder.
                    // The card ID is a timestamp, so we can roughly guess.
                    const creationTimestamp = parseInt(card.id.split('.')[0], 10);
                    if (!isNaN(creationTimestamp) && creationTimestamp > 1000000000000) {
                         card.createdAt = new Date(creationTimestamp).toISOString();
                    } else {
                         card.createdAt = new Date(0).toISOString();
                    }
                }
                if (!card.updatedAt) {
                    card.updatedAt = card.createdAt;
                }
                if (card.suspended === undefined) {
                    card.suspended = false;
                }
            });
        }
    });
  }
};

export function runMigrations(versionedData: VersionedData): VersionedData {
  let currentVersion = versionedData.version || 0;
  let data = versionedData.data;

  // Run migrations sequentially until the data is up to date.
  while (currentVersion < CURRENT_DATA_VERSION) {
    const nextVersion = currentVersion + 1;
    const migrate = MIGRATION_STEPS[nextVersion];

    if (migrate) {
      console.log(`Migrating data from version ${currentVersion} to ${nextVersion}...`);
      try {
        data = migrate(data);
        currentVersion = nextVersion;
      } catch (error) {
        console.error(`Error migrating to version ${nextVersion}:`, error);
        // Stop migration on error to prevent data corruption.
        return { ...versionedData, version: currentVersion, data };
      }
    } else {
      console.warn(`No migration script found for version ${nextVersion}. Stopping migration.`);
      // If a script is missing, we stop to avoid skipping a version.
      break;
    }
  }

  return { ...versionedData, version: currentVersion, data };
}