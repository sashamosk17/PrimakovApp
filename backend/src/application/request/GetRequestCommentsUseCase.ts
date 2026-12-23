import { IRequestRepository, RequestComment } from "../../domain/repositories/IRequestRepository";
import { isRequestHandler } from "../../domain/services/requestAccessPolicy";
import { Result } from "../../shared/Result";
import { storageFailure } from "../../shared/storageFailure";
import { Role } from "../../shared/types";
import { REQUEST_NOT_FOUND } from "./UpdateRequestStatusUseCase";

const COMMENTS_LIMIT = 100;

export interface RequestCommentView {
  id: string;
  text: string;
  createdAt: Date;
  /** null — автор неизвестен (заметка до BE-131) или удалён; id и имя — только обработчикам заявок. */
  author: { type: "CREATOR" | "STAFF"; id?: string; name?: string } | null;
}

export class GetRequestCommentsUseCase {
  constructor(private requestRepository: IRequestRepository) {}

  /** Чужая заявка отвечает так же, как несуществующая. */
  async execute(requestId: string, viewer: { id: string; role: Role }): Promise<Result<RequestCommentView[]>> {
    const found = await this.requestRepository.getById(requestId);
    if (found.isFailure) {
      return storageFailure(`Failed to get comments of request ${requestId}`, found.error);
    }
    const request = found.value;
    const isHandler = isRequestHandler(viewer.role);
    // У заявки стёртой учётки создателя нет: своей она не считается ни для кого (BE-68)
    const isOwn = Boolean(request?.creatorId) && request?.creatorId === viewer.id;
    if (!request || (!isHandler && !isOwn)) {
      return Result.fail(REQUEST_NOT_FOUND);
    }

    const comments = await this.requestRepository.getComments(requestId, COMMENTS_LIMIT);
    if (comments.isFailure) {
      return storageFailure(`Failed to get comments of request ${requestId}`, comments.error);
    }
    return Result.ok(comments.value.map((comment) => this.toView(comment, request.creatorId, isHandler)));
  }

  private toView(comment: RequestComment, creatorId: string, showIdentity: boolean): RequestCommentView {
    const { id, text, createdAt, authorId, authorName } = comment;
    if (!authorId) return { id, text, createdAt, author: null };
    const type = authorId === creatorId ? "CREATOR" : "STAFF";
    const author = showIdentity ? { type, id: authorId, name: authorName ?? undefined } as const : { type } as const;
    return { id, text, createdAt, author };
  }
}
