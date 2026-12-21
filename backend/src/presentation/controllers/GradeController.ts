import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { IUserRepository } from "../../domain/repositories/IUserRepository";
import { GetStudentGradesUseCase } from "../../application/grades/GetStudentGradesUseCase";
import { AdminImportMeshGradesUseCase } from "../../application/grades/AdminImportMeshGradesUseCase";
import { respondWithError } from "./respondWithError";

export class GradeController {
  constructor(
    private readonly gradeRepository: IGradeRepository,
    private readonly userRepository: IUserRepository
  ) {}

  getMyGrades = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const studentId = req.user?.userId;
    if (!studentId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    // Повторённый параметр (?period=1&period=2) Express отдаёт массивом
    const { period } = req.query;
    if (period !== undefined && typeof period !== "string") {
      return respondWithError(res, next, "period must be a string");
    }

    const useCase = new GetStudentGradesUseCase(this.gradeRepository);
    const result = await useCase.execute({ studentId, period });

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value.map((s) => s.toJSON()),
    });
  };

  importMeshGrades = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const { csvData, defaultPeriod, classFilter } = req.body;

    const useCase = new AdminImportMeshGradesUseCase(
      this.gradeRepository,
      this.userRepository
    );

    const result = await useCase.execute({
      csvData,
      defaultPeriod,
      classFilter,
    });

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: result.value,
    });
  };
}

