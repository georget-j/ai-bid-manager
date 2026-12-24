// What stands between a bid and the document that goes to the buyer: must-haves that
// aren't done, answers it would leave out, and answers over the buyer's limit.

import { lengthNote, type AnswerLimits } from "@/lib/answer-limits";

export interface SendRow extends AnswerLimits {
  question_text: string;
  question_class: string;
  is_mandatory: boolean;
  answer_status: string;
  ai_draft?: string | null;
}

export interface SendCheck<T> {
  /** Must-haves to finish before it can be downloaded to send. */
  mustFinish: T[];
  /** Other questions that aren't done, so the document leaves them out. */
  leftOut: T[];
  /** Answers in the document that are longer than the buyer allows. */
  tooLong: T[];
  /** Nothing is done, so there is nothing to send. */
  empty: boolean;
}

export function checkBeforeSending<T extends SendRow>(rows: T[]): SendCheck<T> {
  // The buyer's instructions need no answer.
  const asked = rows.filter((q) => q.question_class !== "guidance");
  const done = asked.filter((q) => q.answer_status === "approved");
  const left = asked.filter((q) => q.answer_status !== "approved");
  return {
    mustFinish: left.filter((q) => q.is_mandatory),
    leftOut: left.filter((q) => !q.is_mandatory),
    tooLong: done.filter((q) => lengthNote(q.ai_draft ?? "", q).over),
    empty: done.length === 0,
  };
}
