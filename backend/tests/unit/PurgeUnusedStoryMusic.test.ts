/** BE-268: файл музыки, на который не ссылается ни одна живая история, стирается. */
import fs from "fs";
import os from "os";
import path from "path";
import { PurgeUnusedStoryMusicUseCase } from "../../src/application/story/PurgeUnusedStoryMusicUseCase";
import { FileMediaStorage } from "../../src/infrastructure/storage/FileMediaStorage";
import { MockStoryRepository } from "../../src/infrastructure/database/memory/MockStoryRepository";
import { Result } from "../../src/shared/Result";
import type { Story } from "../../src/domain/entities/Story";

const NOW = new Date("2026-12-28T12:00:00Z");
const hoursAgo = (hours: number) => new Date(NOW.getTime() - hours * 3600_000);

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "story-music-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

function addFile(name: string, modified: Date): void {
  fs.writeFileSync(path.join(dir, name), "x");
  fs.utimesSync(path.join(dir, name), modified, modified);
}

const story = (musicUrl: string): Story => ({
  id: "s1",
  title: "T",
  description: "D",
  createdAt: NOW,
  expiresAt: new Date(NOW.getTime() + 3600_000),
  viewedBy: [],
  likedBy: [],
  author: "a1",
  musicUrl,
});

describe("PurgeUnusedStoryMusicUseCase", () => {
  it("стирает брошенные файлы старше суток, оставляет занятые и свежие", async () => {
    addFile("used.mp3", hoursAgo(100));
    addFile("orphan.mp3", hoursAgo(25));
    addFile("fresh.mp3", hoursAgo(1));
    const repository = new MockStoryRepository();
    jest.spyOn(repository, "getAll").mockResolvedValue(Result.ok([story("https://s.test/media/stories/used.mp3")]));

    const result = await new PurgeUnusedStoryMusicUseCase(repository, new FileMediaStorage(dir)).execute(NOW);

    expect(result.value).toBe(1);
    expect(fs.readdirSync(dir).sort()).toEqual(["fresh.mp3", "used.mp3"]);
  });

  it.each(["?v=2", "#t=10", "?a=/b"])("ссылка с хвостом %s всё равно занимает файл", async (tail) => {
    addFile("used.mp3", hoursAgo(100));
    const repository = new MockStoryRepository();
    jest
      .spyOn(repository, "getAll")
      .mockResolvedValue(Result.ok([story(`https://s.test/media/stories/used.mp3${tail}`)]));

    await new PurgeUnusedStoryMusicUseCase(repository, new FileMediaStorage(dir)).execute(NOW);

    expect(fs.readdirSync(dir)).toEqual(["used.mp3"]);
  });

  it("не стирает ничего, если список историй не прочитан", async () => {
    addFile("orphan.mp3", hoursAgo(100));
    const repository = new MockStoryRepository();
    jest.spyOn(repository, "getAll").mockResolvedValue(Result.fail("db down"));

    const result = await new PurgeUnusedStoryMusicUseCase(repository, new FileMediaStorage(dir)).execute(NOW);

    expect(result.isFailure).toBe(true);
    expect(fs.readdirSync(dir)).toEqual(["orphan.mp3"]);
  });

  it("каталога ещё нет — стирать нечего", async () => {
    const storage = new FileMediaStorage(path.join(dir, "missing"));

    const result = await new PurgeUnusedStoryMusicUseCase(new MockStoryRepository(), storage).execute(NOW);

    expect(result.value).toBe(0);
  });
});
