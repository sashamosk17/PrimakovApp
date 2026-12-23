/** BE-184: use case проверяет фото сам, а не только схема запроса. */
import { UpdateProfileUseCase } from "../../src/application/user/UpdateProfileUseCase";
import { avatarUrl as photo } from "../helpers/avatars";
import { MockUserRepository } from "../../src/infrastructure/database/memory/MockUserRepository";

describe("UpdateProfileUseCase: фото профиля (BE-184)", () => {
  it.each(["https://example.com/a.png", "data:image/svg+xml;base64,PHN2Zy8+"])("отклоняет %s", async (avatarUrl) => {
    const repo = new MockUserRepository();
    const update = jest.spyOn(repo, "update");

    const result = await new UpdateProfileUseCase(repo).execute({ userId: "user-1", avatarUrl });

    expect(result.isFailure).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });

  it("принимает data:image в base64", async () => {
    const avatarUrl = photo("png");
    const result = await new UpdateProfileUseCase(new MockUserRepository()).execute({ userId: "user-1", avatarUrl });

    expect(result.value.avatarUrl).toBe(avatarUrl);
  });
});
