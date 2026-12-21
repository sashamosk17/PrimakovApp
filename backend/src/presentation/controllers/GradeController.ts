import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { IGradeRepository } from "../../domain/repositories/IGradeRepository";
import { GetStudentGradesUseCase } from "../../application/grades/GetStudentGradesUseCase";
import { respondWithError } from "./respondWithError";

export class GradeController {
  constructor(private readonly gradeRepository: IGradeRepository) {}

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
}
