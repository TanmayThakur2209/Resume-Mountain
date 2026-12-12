export interface PublicApplicationQuestion {
  id: string;
  questionText: string;
  questionType: string;
  required: boolean;
}

export function findMissingRequiredMultipleChoiceQuestion<TQuestion extends PublicApplicationQuestion>(
  questions: readonly TQuestion[],
  answers: Record<string, unknown>,
): TQuestion | undefined {
  return questions.find((question) => {
    if (!question.required || question.questionType !== "multiple_choice") return false;
    const answer = answers[question.id];
    return !Array.isArray(answer) || answer.length === 0;
  });
}
