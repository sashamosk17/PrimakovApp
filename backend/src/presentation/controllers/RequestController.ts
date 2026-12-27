import { randomUUID } from "crypto";
import { NextFunction, Request, Response } from "express";
import {
  IRequestRepository,
  REQUEST_CONFLICT,
  RequestType,
  Request as SupportRequest,
} from "../../domain/repositories/IRequestRepository";
import { IAuditRepository } from "../../domain/repositories/IAuditRepository";
import { isRequestHandler } from "../../domain/services/requestAccessPolicy";
import { AuthenticatedRequest } from "../types";
import { CreateRequestInput, RequestListQuery, UpdateRequestStatusInput, requestType as requestTypeSchema } from "../../domain/validation/requestSchemas";
import { CreateRequestUseCase } from "../../application/request/CreateRequestUseCase";
import { GetUserRequestsUseCase } from "../../application/request/GetUserRequestsUseCase";
import { GetAssignedRequestsUseCase } from "../../application/request/GetAssignedRequestsUseCase";
import {
  UpdateRequestStatusUseCase,
  REQUEST_NOT_FOUND,
  REQUEST_FORBIDDEN,
} from "../../application/request/UpdateRequestStatusUseCase";
import { GetActiveRequestsUseCase } from "../../application/request/GetActiveRequestsUseCase";
import { GetRequestsByTypeUseCase } from "../../application/request/GetRequestsByTypeUseCase";
import { GetRequestCommentsUseCase } from "../../application/request/GetRequestCommentsUseCase";
import { respondWithError } from "./respondWithError";

const UPDATE_ERROR_STATUS: Record<string, number> = {
  [REQUEST_NOT_FOUND]: 404,
  [REQUEST_FORBIDDEN]: 403,
  [REQUEST_CONFLICT]: 409,
};

export class RequestController {
  constructor(
    private repository: IRequestRepository,
    private auditRepository?: IAuditRepository
  ) {}

  create = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    // Тело проверено createRequestSchema; id, status, assigneeId и создатель клиентом не задаются
    const body = req.body as CreateRequestInput;
    const requestData: SupportRequest = {
      id: randomUUID(),
      type: body.type,
      title: body.title,
      description: body.description ?? "",
      status: "PENDING",
      priority: body.priority ?? "MEDIUM",
      creatorId: req.user!.userId,
      roomId: body.roomId,
      createdAt: new Date(),
      updatedAt: new Date(),
      notes: body.notes,
    };

    const useCase = new CreateRequestUseCase(this.repository);
    const result = await useCase.execute(requestData);

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.status(201).json({
      status: "success",
      data: {
        ...requestData,
        message: "Request created successfully",
        createdAt: requestData.createdAt.toISOString(),
        updatedAt: requestData.updatedAt.toISOString(),
      },
    });
  };

  getUserRequests = async (req: Request, res: Response, next: NextFunction) => {
    const viewer = (req as AuthenticatedRequest).user;

    if (!viewer?.userId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    const useCase = new GetUserRequestsUseCase(this.repository);
    const result = await useCase.execute(viewer.userId, req.query as unknown as RequestListQuery);

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    // Автор без прав персонала исполнителя не видит ни по id, ни по имени (BE-252, BE-272): undefined в JSON не попадает
    const isHandler = isRequestHandler(viewer.role);
    return res.json({
      status: "success",
      data: isHandler ? result.value : result.value.map((own) => ({ ...own, assigneeId: undefined, assigneeName: undefined })),
    });
  };

  getAssignedRequests = async (req: Request, res: Response, next: NextFunction) => {
    const assigneeId = (req as AuthenticatedRequest).user?.userId;

    if (!assigneeId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    const useCase = new GetAssignedRequestsUseCase(this.repository);
    const result = await useCase.execute(assigneeId, req.query as unknown as RequestListQuery);

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  updateStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { status, notes } = req.body as UpdateRequestStatusInput;

    const useCase = new UpdateRequestStatusUseCase(this.repository, this.auditRepository);
    const result = await useCase.execute({
      id: req.params.id,
      status,
      notes,
      actorId: req.user!.userId,
      actorRole: req.user!.role,
      actorEmail: req.user!.email,
      ipAddress: req.ip,
    });

    if (result.isFailure) {
      return respondWithError(res, next, result.error, UPDATE_ERROR_STATUS[result.error as string] ?? 400);
    }

    return res.json({
      status: "success",
      data: { message: "Request updated successfully" },
    });
  };

  getComments = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { userId, role } = req.user!;
    const result = await new GetRequestCommentsUseCase(this.repository).execute(req.params.id, { id: userId, role });

    if (result.isFailure) {
      return respondWithError(res, next, result.error, result.error === REQUEST_NOT_FOUND ? 404 : 400);
    }

    return res.json({ status: "success", data: result.value });
  };

  getActive = async (req: Request, res: Response, next: NextFunction) => {
    const useCase = new GetActiveRequestsUseCase(this.repository);
    const result = await useCase.execute();

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };

  getByType = async (req: Request, res: Response, next: NextFunction) => {
    const { type } = req.params;
    const requestType = type.toUpperCase() as RequestType;

    if (!requestTypeSchema.options.includes(requestType)) {
      return res.status(400).json({
        status: "error",
        error: { message: "Invalid request type" },
      });
    }

    const useCase = new GetRequestsByTypeUseCase(this.repository);
    const result = await useCase.execute(requestType, req.query as unknown as RequestListQuery);

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };
}
