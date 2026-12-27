import { randomUUID } from "crypto";
import {
  IRequestRepository,
  REQUEST_CONFLICT,
  Request,
  RequestChanges,
  RequestComment,
  RequestExpectation,
  RequestPage,
  RequestPriority,
  RequestStatus,
  RequestType,
} from "../../../domain/repositories/IRequestRepository";
import { Result } from "../../../shared/Result";

const PRIORITY_RANK: Record<RequestPriority, number> = { URGENT: 4, HIGH: 3, MEDIUM: 2, LOW: 1 };

const newestFirst = (a: Request, b: Request): number => b.createdAt.getTime() - a.createdAt.getTime();
const urgentFirst = (a: Request, b: Request): number =>
  PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || newestFirst(a, b);

const isClosed = (r: Request): boolean => r.status === "COMPLETED" || r.status === "CANCELLED";

/** Открытые по `openOrder`, затем закрытые от новых к старым — как ORDER BY в Postgres. */
const openFirst =
  (openOrder: (a: Request, b: Request) => number) =>
  (a: Request, b: Request): number =>
    Number(isClosed(a)) - Number(isClosed(b)) || (isClosed(a) ? newestFirst(a, b) : openOrder(a, b));

const urgentThenOldest = (a: Request, b: Request): number =>
  PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority] || newestFirst(b, a);

export class MockRequestRepository implements IRequestRepository {
  /** Имена авторов: в Postgres они читаются из users. */
  readonly authorNames = new Map<string, string>();
  private requests: Request[] = [];
  private comments: Array<Omit<RequestComment, "authorName"> & { requestId: string }> = [];

  constructor() {
    this.initializeTestData();
  }

  private initializeTestData(): void {
    const now = new Date();
    this.requests = [
      {
        id: "req-1",
        type: "IT",
        title: "Не работает проектор в 101",
        description: "Проектор не включается с пульта",
        status: "PENDING",
        priority: "HIGH",
        creatorId: "user-1",
        roomId: "room-101",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "req-2",
        type: "MAINTENANCE",
        title: "Сломан стул в 201",
        description: "У стула сломана ножка",
        status: "IN_PROGRESS",
        priority: "LOW",
        creatorId: "user-2",
        assigneeId: "user-1",
        roomId: "room-201",
        createdAt: now,
        updatedAt: now,
      },
      {
        id: "req-3",
        type: "CLEANING",
        title: "Уборка после лабораторной",
        description: "Требуется влажная уборка в 202",
        status: "COMPLETED",
        priority: "MEDIUM",
        creatorId: "user-1",
        assigneeId: "user-2",
        roomId: "room-202",
        createdAt: now,
        updatedAt: now,
        completedAt: now,
      },
    ];
  }

  async getAll(): Promise<Result<Request[]>> {
    return Result.ok(this.requests);
  }

  async getPage({ limit, offset }: RequestPage): Promise<Result<Request[]>> {
    return Result.ok([...this.requests].sort(openFirst(urgentFirst)).slice(offset, offset + limit));
  }

  async getById(id: string): Promise<Result<Request | null>> {
    const req = this.requests.find((r) => r.id === id);
    return Result.ok(req || null);
  }

  async getByCreator(creatorId: string, { limit, offset }: RequestPage): Promise<Result<Request[]>> {
    const own = this.requests.filter((r) => r.creatorId === creatorId).sort(openFirst(newestFirst));
    return Result.ok(own.slice(offset, offset + limit));
  }

  async getByAssignee(assigneeId: string, { limit, offset }: RequestPage): Promise<Result<Request[]>> {
    const assigned = this.requests.filter((r) => r.assigneeId === assigneeId).sort(openFirst(urgentThenOldest));
    return Result.ok(assigned.slice(offset, offset + limit));
  }

  async getByStatus(status: RequestStatus): Promise<Result<Request[]>> {
    return Result.ok(this.requests.filter((r) => r.status === status));
  }

  async getByType(type: RequestType, { limit, offset }: RequestPage): Promise<Result<Request[]>> {
    const ofType = this.requests.filter((r) => r.type === type).sort(urgentFirst);
    return Result.ok(ofType.slice(offset, offset + limit));
  }

  async getByRoom(roomId: string): Promise<Result<Request[]>> {
    return Result.ok(this.requests.filter((r) => r.roomId === roomId));
  }

  async getActive(): Promise<Result<Request[]>> {
    return Result.ok(
      this.requests.filter((r) => r.status !== "COMPLETED" && r.status !== "CANCELLED")
    );
  }

  async save(request: Request): Promise<Result<void>> {
    this.requests.push(request);
    this.addComment(request.id, request.creatorId, request.notes);
    return Result.ok();
  }

  async update(
    id: string,
    changes: RequestChanges,
    expected: RequestExpectation,
    authorId: string
  ): Promise<Result<Request>> {
    const index = this.requests.findIndex(
      (r) =>
        r.id === id &&
        r.status === expected.status &&
        (expected.assigneeId === undefined || r.assigneeId === expected.assigneeId)
    );
    if (index < 0) {
      return Result.fail(REQUEST_CONFLICT);
    }
    // Как в Postgres: undefined не пишется, пустая строка очищает
    const written = Object.fromEntries(
      Object.entries(changes)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, value === "" ? null : value])
    );
    const previousNotes = this.requests[index].notes;
    this.requests[index] = { ...this.requests[index], ...written, updatedAt: new Date() };
    const { notes } = this.requests[index];
    if (notes !== previousNotes) this.addComment(id, authorId, notes);
    return Result.ok({ ...this.requests[index] });
  }

  async getComments(requestId: string, limit: number): Promise<Result<RequestComment[]>> {
    const history = this.comments.filter((c) => c.requestId === requestId).slice(-limit);
    return Result.ok(
      history.map(({ id, authorId, text, createdAt }) => ({
        id,
        authorId,
        authorName: (authorId && this.authorNames.get(authorId)) || null,
        text,
        createdAt,
      }))
    );
  }

  private addComment(requestId: string, authorId: string, text: string | null | undefined): void {
    if (!text?.trim()) return;
    this.comments.push({ id: randomUUID(), requestId, authorId, text, createdAt: new Date() });
  }

  async updateSla(
    id: string,
    slaDeadlineAt: Date,
    slaBreached: boolean,
    expectedPriority: RequestPriority
  ): Promise<Result<boolean>> {
    const index = this.requests.findIndex(
      (r) =>
        r.id === id && r.status !== "COMPLETED" && r.status !== "CANCELLED" && r.priority === expectedPriority
    );
    if (index < 0) {
      return Result.ok(false);
    }
    this.requests[index] = { ...this.requests[index], slaDeadlineAt, slaBreached, updatedAt: new Date() };
    return Result.ok(true);
  }
}

