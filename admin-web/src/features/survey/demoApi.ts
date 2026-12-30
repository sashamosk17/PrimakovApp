import { schoolDate } from "../../api/snapshot";
import type { BankQuestion, Survey, SurveyOptions, SurveyResults } from "../../types";
import { addDays } from "../canteen/week";
import type { SurveyApi } from "./api";
import { defaultQuestions } from "./defaultQuestions";

const OPTIONS: SurveyOptions = {
  teachers: [
    { id: "demo-1", name: "Соколова Анна", subjects: [{ name: "Алгебра", groups: ["10-А", "10-Б"] }, { name: "Геометрия", groups: ["10-А"] }] },
    { id: "demo-2", name: "Смирнов Олег", subjects: [{ name: "Физика", groups: ["10-А", "11-А"] }] },
  ],
  groups: [{ name: "10-А", students: 24 }, { name: "10-Б", students: 22 }, { name: "11-А", students: 19 }],
};
type Target = Pick<Survey, "teacherId" | "teacherName" | "subject" | "groups">;
const ALL: Target = { teacherId: null, teacherName: null, subject: null, groups: [] };

/** Опросы без сервера: изменения живут, пока открыта вкладка. */
export function createDemoApi(): SurveyApi {
  const today = schoolDate();
  const questions = defaultQuestions().map((question, index) => ({ ...question, id: `q${index}` }));
  const status = (startsOn: string, endsOn: string): Survey["status"] =>
    today < startsOn ? "SCHEDULED" : today > endsOn ? "CLOSED" : "OPEN";
  const make = (id: string, title: string, titleEn: string | null, startsOn: string, endsOn: string, forms: number, target = ALL): Survey => ({
    id, title, titleEn, startsOn, endsOn, forms, status: status(startsOn, endsOn), publishedAt: null, questions, ...target,
  });
  let surveys = [
    make("demo-open", "Текущий опрос", "Current survey", addDays(today, -3), addDays(today, 10), 17,
      { teacherId: "demo-1", teacherName: "Соколова Анна", subject: "Алгебра", groups: ["10-А", "10-Б"] }),
    make("demo-closed", "Прошлый опрос", "Previous survey", addDays(today, -60), addDays(today, -46), 27),
  ];
  let hidden: string[] = [];
  let created = 0;
  let bank: BankQuestion[] = questions.map(question => ({ ...question, isDefault: true }));

  return {
    list: async () => surveys,
    getOptions: async () => OPTIONS,
    getQuestions: async () => bank,
    saveQuestion: async (id, input) => {
      bank = id ? bank.map(old => (old.id === id ? { ...input, id } : old)) : [...bank, { ...input, id: `bank-${++created}` }];
    },
    removeQuestion: async id => { bank = bank.filter(question => question.id !== id); },
    save: async (id, input) => {
      const survey: Survey = {
        ...input, id: id ?? `demo-${++created}`, forms: 0, publishedAt: null, status: status(input.startsOn, input.endsOn),
        teacherName: OPTIONS.teachers.find(teacher => teacher.id === input.teacherId)?.name ?? null,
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
