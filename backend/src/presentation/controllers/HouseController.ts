import { NextFunction, Response } from "express";
import { AuthenticatedRequest } from "../types";
import { HousePointTransaction } from "../../domain/entities/HousePointTransaction";
import { IHouseRepository } from "../../domain/repositories/IHouseRepository";
import { GetHouseCupStandingsUseCase } from "../../application/house/GetHouseCupStandingsUseCase";
import {
  AwardHousePointsUseCase,
  HOUSE_AWARD_DUPLICATE,
  HOUSE_POINTS_AWARD_FAILED,
} from "../../application/house/AwardHousePointsUseCase";
import { respondWithError } from "./respondWithError";

/** Ленту начислений видят все роли: кто начислил и кому — не отдаём (BE-155). */
const toFeedItem = (t: HousePointTransaction) => ({
  id: t.id,
  house: t.house,
  points: t.points,
  category: t.category,
  reason: t.reason,
  createdAt: t.createdAt.toISOString(),
});

export class HouseController {
  constructor(private readonly houseRepository: IHouseRepository) {}

  getStandings = async (_req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const useCase = new GetHouseCupStandingsUseCase(this.houseRepository);
    const result = await useCase.execute();

    if (result.isFailure) {
      return respondWithError(res, next, result.error);
    }

    return res.json({
      status: "success",
      data: {
        standings: result.value.standings,
        recentTransactions: result.value.recentTransactions.map(toFeedItem),
      },
    });
  };

  awardPoints = async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const teacherId = req.user?.userId;
    if (!teacherId) {
      return res.status(401).json({
        status: "error",
        error: { message: "Unauthorized" },
      });
    }

    const { house, points, category, reason, studentId } = req.body;

    const useCase = new AwardHousePointsUseCase(this.houseRepository);
    const result = await useCase.execute({
      house,
      points,
      category,
      reason,
      awardedBy: teacherId,
      studentId,
    });

    // Сбой хранилища — 500 через errorHandlerMiddleware, остальные неудачи — ошибки ввода
    if (result.error === HOUSE_POINTS_AWARD_FAILED) {
      return next(new Error(result.error));
    }

    if (result.isFailure) {
      return respondWithError(res, next, result.error, result.error === HOUSE_AWARD_DUPLICATE ? 409 : 400);
    }

    return res.json({
      status: "success",
      data: result.value.toJSON(),
    });
  };
}

