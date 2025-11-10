import { Question, ReadingComprehensionQuestion } from './types';

export const calculateScore = (
  q: Question,
  userAnswer: any,
  maxPoints: number
): number => {
  if (userAnswer === null || userAnswer === undefined) {
    return 0;
  }

  switch (q.type) {
    case 'multiple_choice':
      return userAnswer === q.correctAnswerIndex ? maxPoints : 0;

    case 'multiple_select':
      if (
        Array.isArray(userAnswer) &&
        q.correctAnswerIndices.length === userAnswer.length &&
        q.correctAnswerIndices.every(i => userAnswer.includes(i))
      ) {
        return maxPoints;
      }
      return 0;

    case 'true_false':
      return userAnswer === q.correctAnswer ? maxPoints : 0;
      
    case 'true_false_multi':
       if (
        Array.isArray(userAnswer) &&
        q.correctAnswers.length === userAnswer.length &&
        q.correctAnswers.every((val, i) => val === userAnswer[i])
      ) {
        return maxPoints;
      }
      return 0;

    case 'matching':
      if (!Array.isArray(userAnswer)) return 0;
      const correctPairsCount = q.correctPairs.length;
      let matchedPairs = 0;
      q.correctPairs.forEach(pair => {
        const promptIndex = q.prompts.indexOf(pair.prompt);
        // The answer stored in userAnswer is the index in the *original* answers array
        const answerIndexInOriginal = userAnswer[promptIndex]; 
        const selectedAnswerText = q.answers[answerIndexInOriginal];

        if (selectedAnswerText === pair.answer) {
          matchedPairs++;
        }
      });
      // All pairs must be matched correctly
      return matchedPairs === correctPairsCount ? maxPoints : 0;


    case 'fill_in_blank':
      if (
        Array.isArray(userAnswer) && typeof userAnswer[0] === 'string' &&
        q.correctAnswers[0].some(
          ans => ans.toLowerCase().trim() === userAnswer[0].toLowerCase().trim()
        )
      ) {
        return maxPoints;
      }
      return 0;

    case 'reading_comprehension':
      if (!Array.isArray(userAnswer) || q.subQuestions.length === 0) {
        return 0;
      }
      let subQuestionScore = 0;

      q.subQuestions.forEach((subQ, i) => {
        const subAns = userAnswer[i];
        const subMaxPoints = subQ.points;
        
        let subIsCorrect = false;
         switch(subQ.type) {
            case 'multiple_choice':
                subIsCorrect = subAns === subQ.correctAnswerIndex;
                break;
            case 'multiple_select':
                subIsCorrect = Array.isArray(subAns) && subQ.correctAnswerIndices.length === subAns.length && subQ.correctAnswerIndices.every(i => subAns.includes(i));
                break;
            case 'true_false':
                subIsCorrect = subAns === subQ.correctAnswer;
                break;
            case 'fill_in_blank':
                subIsCorrect = typeof subAns === 'string' && subQ.correctAnswers[0].some(ans => ans.toLowerCase().trim() === subAns.toLowerCase().trim());
                break;
        }

        if (subIsCorrect) {
          subQuestionScore += subMaxPoints;
        }
      });

      return subQuestionScore;

    default:
      return 0;
  }
};