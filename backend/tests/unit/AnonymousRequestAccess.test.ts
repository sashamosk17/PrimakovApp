import { GetRequestCommentsUseCase } from "../../src/application/request/GetRequestCommentsUseCase";
import { REQUEST_NOT_FOUND } from "../../src/application/request/UpdateRequestStatusUseCase";
import { Request } from "../../src/domain/repositories/IRequestRepository";
import { MockRequestRepository } from "../../src/infrastructure/database/memory/MockRequestRepository";

const CREATED = new Date("2026-10-01T10:00:00.000Z");
const anonymous: Request = {
  id: "req-anonymous", type: "IT", title: "Текст удалён", description: "", status: "PENDING", priority: "LOW",
  creatorId: "", createdAt: CREATED, updatedAt: CREATED,
};

describe("Заявка стёртой учётки (BE-68)", () => {
  // null и undefined возможны только в обход типов: у заявки без создателя владельца нет ни для кого
  it.each([
    ["пустая строка", "", ""],
    ["undefined у обоих", undefined, undefined],
    ["null у обоих", null, null],
    ["обычный id", "", "user-1"],
  ])("не считается своей: %s", async (_name, creatorId, viewerId) => {
    const repo = new MockRequestRepository();
    await repo.save({ ...anonymous, creatorId: creatorId as string });

    const result = await new GetRequestCommentsUseCase(repo).execute(anonymous.id, {
      id: viewerId as string,
      role: "STUDENT",
    });

    expect(result.error).toBe(REQUEST_NOT_FOUND);
  });

  it("сотрудник читает историю", async () => {
    const repo = new MockRequestRepository();
    await repo.save(anonymous);
    await repo.update(anonymous.id, { notes: "Починил" }, { status: "PENDING" }, "staff-1");

    const result = await new GetRequestCommentsUseCase(repo).execute(anonymous.id, { id: "staff-1", role: "STAFF" });

    expect(result.value).toMatchObject([{ text: "Починил", author: { type: "STAFF", id: "staff-1" } }]);
  });
});
