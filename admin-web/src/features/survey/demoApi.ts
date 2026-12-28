import { schoolDate } from "../../api/snapshot";
import type { Survey, SurveyResults } from "../../types";
import { addDays } from "../canteen/week";
import type { SurveyApi } from "./api";
import { defaultQuestions } from "./defaultQuestions";

/** Опросы без сервера: изменения живут, пока открыта вкладка. */
export function createDemoApi(): SurveyApi {
  const today = schoolDate();
  const questions = defaultQuestions().map((question, index) => ({ ...question, id: `q${index}` }));
  const status = (startsOn: string, endsOn: string): Survey["status"] =>
    today < startsOn ? "SCHEDULED" : today > endsOn ? "CLOSED" : "OPEN";
  const make = (id: string, title: string, titleEn: string | null, startsOn: string, endsOn: string, forms: number): Survey => ({
    id, title, titleEn, startsOn, endsOn, forms, status: status(startsOn, endsOn), publishedAt: null, questions,
  });
  let surveys = [
    make("demo-open", "Текущий опрос", "Current survey", addDays(today, -3), addDays(today, 10), 41),
    make("demo-closed", "Прошлый опрос", "Previous survey", addDays(today, -60), addDays(today, -46), 27),
  ];
  let hidden: string[] = [];
  let created = 0;

  return {
    list: async () => surveys,
    save: async (id, input) => {
      const survey: Survey = {
        ...input, id: id ?? `demo-${++created}`, forms: 0, publishedAt: null, status: status(input.startsOn, input.endsOn),
        questions: input.questions.map((question, index) => ({ ...question, id: `q${index}` })),
      };
      surveys = id ? surveys.map(old => (old.id === id ? survey : old)) : [survey, ...surveys];
    },
    remove: async id => { surveys = surveys.filter(survey => survey.id !== id); },
    publish: async id => {
      surveys = surveys.map(survey => (survey.id === id ? { ...survey, publishedAt: new Date().toISOString() } : survey));
    },
    getResults: async (id): Promise<SurveyResults> => {
      const survey = surveys.find(item => item.id === id)!;
      const rated = survey.questions.filter(({ kind }) => kind === "RATING");
      const open = survey.questions.find(({ kind }) => kind === "TEXT");
      return {
        ...survey,
        teachers: [
          {
            teacherId: "demo-1", teacherName: "Соколова Анна", forms: 24, isWithheld: false,
            questions: rated.map((question, index) => ({ ...question, rated: 24 - index, unsure: index, average: 4.6 - index * 0.3 })),
            comments: open ? [{ id: "c1", questionId: open.id, text: "Разбор ошибок после контрольной.", isHidden: hidden.includes("c1") }] : [],
          },
          { teacherId: "demo-2", teacherName: "Смирнов Олег", forms: 3, isWithheld: true, questions: [], comments: [] },
        ],
      };
    },
    setCommentHidden: async (_id, commentId, isHidden) => {
      hidden = isHidden ? [...hidden, commentId] : hidden.filter(id => id !== commentId);
    },
  };
}
