import type { SurveyQuestionInput } from "../../types";

export const DEFAULT_TITLE = { ru: "Оценка преподавания", en: "Teaching survey" };

/** Начальный пул демо-режима; на сервере его заполняет миграция 076. */
export const defaultQuestions = (): SurveyQuestionInput[] => [
  { kind: "RATING", text: "Учитель понятно объясняет, чего ждёт от учеников и как ставит оценки", textEn: "The teacher makes the requirements and grading clear" },
  { kind: "RATING", text: "Учитель ясно и последовательно объясняет материал", textEn: "The teacher explains the material clearly and in order" },
  { kind: "RATING", text: "Учитель поддерживает контакт с классом", textEn: "The teacher keeps in touch with the class" },
  { kind: "RATING", text: "Учителю можно задать вопрос вне урока", textEn: "I can ask the teacher a question outside the lesson" },
  { kind: "TEXT", text: "Что было полезно?", textEn: "What was useful?" },
  { kind: "TEXT", text: "Что стоит изменить?", textEn: "What should change?" },
];
