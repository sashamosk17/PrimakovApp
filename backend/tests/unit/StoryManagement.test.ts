import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { CreateStoryUseCase } from "../../src/application/story/CreateStoryUseCase";
import { UpdateStoryUseCase } from "../../src/application/story/UpdateStoryUseCase";
import { DeleteStoryUseCase } from "../../src/application/story/DeleteStoryUseCase";
import { STORY_FORBIDDEN, STORY_NOT_FOUND } from "../../src/application/story/storyPolicy";
import { Result } from "../../src/shared/Result";

const admin = { userId: "admin-1", role: "ADMIN" as const };
const teacher1 = { userId: "teacher-1", role: "TEACHER" as const };

describe("Story Management UseCases", () => {
  let storyRepo: MockStoryRepository;
  let createUseCase: CreateStoryUseCase;
  let updateUseCase: UpdateStoryUseCase;
  let deleteUseCase: DeleteStoryUseCase;

  beforeEach(() => {
    storyRepo = new MockStoryRepository();
    createUseCase = new CreateStoryUseCase(storyRepo);
    updateUseCase = new UpdateStoryUseCase(storyRepo);
    deleteUseCase = new DeleteStoryUseCase(storyRepo);
  });

  describe("CreateStoryUseCase", () => {
    it("should successfully create a story with short text and interactive link", async () => {
      const result = await createUseCase.execute({
        title: "Хакатон Primakov Digital 2026",
        description: "Регистрация команд открыта! Успейте подать заявку до 10 ноября.",
        imageUrl: "https://primakov.school/images/hackathon.jpg",
        linkUrl: "https://primakov.school/hackathon",
        linkText: "Подать заявку",
        expiresInDays: 5,
        author: "admin-1",
      });

      expect(result.isSuccess).toBe(true);
      const story = result.value;
      expect(story.id).toBeDefined();
      expect(story.title).toBe("Хакатон Primakov Digital 2026");
      expect(story.description).toBe("Регистрация команд открыта! Успейте подать заявку до 10 ноября.");
      expect(story.linkUrl).toBe("https://primakov.school/hackathon");
      expect(story.linkText).toBe("Подать заявку");

      const saved = await storyRepo.getById(story.id);
      expect(saved.isSuccess).toBe(true);
      expect(saved.value?.title).toBe("Хакатон Primakov Digital 2026");
    });

    it("should fail when title is empty", async () => {
      const result = await createUseCase.execute({
        title: "",
        description: "Some description",
        author: "admin-1",
      });
      expect(result.isFailure).toBe(true);
      expect(result.error).toContain("Title");
    });

    it("should fail when description is empty", async () => {
      const result = await createUseCase.execute({
        title: "Some title",
        description: "",
        author: "admin-1",
      });
      expect(result.isFailure).toBe(true);
      expect(result.error).toContain("Description");
    });
  });

  describe("UpdateStoryUseCase", () => {
    it("should successfully update existing story fields", async () => {
      const result = await updateUseCase.execute({
        id: "5a000000-0000-4000-8000-000000000001",
        actor: admin,
        title: "Обновленный день открытых дверей",
        description: "Новое расписание экскурсий по кампусу",
        linkUrl: "https://primakov.school/openday",
        linkText: "Подробнее о программе",
      });

      expect(result.isSuccess).toBe(true);
      const updated = result.value;
      expect(updated.title).toBe("Обновленный день открытых дверей");
      expect(updated.description).toBe("Новое расписание экскурсий по кампусу");
      expect(updated.linkUrl).toBe("https://primakov.school/openday");
      expect(updated.linkText).toBe("Подробнее о программе");

      const saved = await storyRepo.getById("5a000000-0000-4000-8000-000000000001");
      expect(saved.value?.title).toBe("Обновленный день открытых дверей");
    });

    it("keeps a view recorded while the story was being edited (BE-160)", async () => {
      const save = storyRepo.save.bind(storyRepo);
      jest.spyOn(storyRepo, "getById").mockImplementationOnce(async () => {
        const story = (await storyRepo.getAll()).value.find((s) => s.id === "5a000000-0000-4000-8000-000000000001")!;
        return Result.ok({ ...story, viewedBy: [...story.viewedBy] });
      });
      jest.spyOn(storyRepo, "save").mockImplementationOnce(async (story) => {
        await storyRepo.markAsViewed("5a000000-0000-4000-8000-000000000001", "late-viewer");
        return save(story);
      });

      await updateUseCase.execute({ id: "5a000000-0000-4000-8000-000000000001", actor: admin, title: "Правка" });

      const saved = (await storyRepo.getById("5a000000-0000-4000-8000-000000000001")).value;
      expect(saved).toMatchObject({ title: "Правка", viewedBy: ["user-1", "user-2", "late-viewer"] });
    });

    it("should fail when story is not found", async () => {
      const result = await updateUseCase.execute({
        id: "non-existent-id",
        actor: admin,
        title: "New Title",
      });

      expect(result.isFailure).toBe(true);
      expect(result.error).toContain("not found");
    });
  });

  describe("DeleteStoryUseCase", () => {
    it("should delete a story by id", async () => {
      const result = await deleteUseCase.execute("5a000000-0000-4000-8000-000000000002", admin);
      expect(result.isSuccess).toBe(true);

      const found = await storyRepo.getById("5a000000-0000-4000-8000-000000000002");
      expect(found.value).toBeNull();
    });
  });

  describe("Права учителя (BE-135)", () => {
    it("учитель не меняет чужую сторис, она остаётся прежней", async () => {
      const result = await updateUseCase.execute({ id: "5a000000-0000-4000-8000-000000000001", actor: teacher1, title: "Подмена" });

      expect(result.isFailure).toBe(true);
      expect(result.error).toBe(STORY_FORBIDDEN);
      expect((await storyRepo.getById("5a000000-0000-4000-8000-000000000001")).value?.title).toBe("День открытых дверей");
    });

    it("учитель не удаляет чужую сторис", async () => {
      const result = await deleteUseCase.execute("5a000000-0000-4000-8000-000000000001", teacher1);

      expect(result.error).toBe(STORY_FORBIDDEN);
      expect((await storyRepo.getById("5a000000-0000-4000-8000-000000000001")).value).not.toBeNull();
    });

    it("сторис без автора меняет только администрация", async () => {
      const story = (await storyRepo.getById("5a000000-0000-4000-8000-000000000002")).value!;
      await storyRepo.save({ ...story, author: "" });

      expect((await updateUseCase.execute({ id: "5a000000-0000-4000-8000-000000000002", actor: teacher1, title: "X" })).error).toBe(STORY_FORBIDDEN);
      expect((await updateUseCase.execute({ id: "5a000000-0000-4000-8000-000000000002", actor: admin, title: "X" })).isSuccess).toBe(true);
    });

    it("ошибка валидации не оставляет сторис изменённой", async () => {
      const result = await updateUseCase.execute({ id: "5a000000-0000-4000-8000-000000000002", actor: teacher1, title: "Новое", description: "  " });

      expect(result.isFailure).toBe(true);
      expect((await storyRepo.getById("5a000000-0000-4000-8000-000000000002")).value?.title).toBe("Научная конференция");
    });

    it("несуществующая сторис при удалении → not found", async () => {
      expect((await deleteUseCase.execute("missing", admin)).error).toBe(STORY_NOT_FOUND);
    });
  });
});
