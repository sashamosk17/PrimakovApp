import { randomUUID } from "crypto";
import { HousePointTransaction, HouseName, HouseCategory } from "../../domain/entities/HousePointTransaction";
import { IHouseRepository } from "../../domain/repositories/IHouseRepository";
import { Result } from "../../shared/Result";
import { describeError } from "../../shared/describeError";

export const HOUSE_POINTS_AWARD_FAILED = "Failed to award house points";
export const HOUSE_AWARD_INVALID_STUDENT = "Student not found in this house";
export const HOUSE_AWARD_DUPLICATE = "The same award has just been recorded";

export interface AwardHousePointsRequest {
  house: HouseName;
  points: number;
  category: HouseCategory;
  reason: string;
  awardedBy: string;
  studentId?: string;
  /** Задаёт только сервер (импорт из файла); по умолчанию — сейчас. */
  createdAt?: Date;
}

export class AwardHousePointsUseCase {
  constructor(private readonly houseRepository: IHouseRepository) {}

  public async execute(request: AwardHousePointsRequest): Promise<Result<HousePointTransaction>> {
    try {
      const validHouses: HouseName[] = ["NORTH", "SOUTH", "EAST", "WEST"];
      if (!validHouses.includes(request.house)) {
        return Result.fail(`Invalid house: ${request.house}. Must be NORTH, SOUTH, EAST, or WEST.`);
      }

      if (!request.points || request.points <= 0) {
        return Result.fail("Points must be a positive number");
      }

      if (!request.reason || !request.reason.trim()) {
        return Result.fail("Reason is required");
      }

      const transaction = new HousePointTransaction(
        randomUUID(),
        request.house,
        Math.floor(request.points),
        request.category,
        request.reason.trim(),
        request.awardedBy,
        request.studentId,
        request.createdAt ?? new Date()
      );

      const outcome = await this.houseRepository.addPoints(transaction);
      if (outcome === "INVALID_STUDENT") {
        return Result.fail(HOUSE_AWARD_INVALID_STUDENT);
      }
      if (outcome === "DUPLICATE") {
        return Result.fail(HOUSE_AWARD_DUPLICATE);
      }

      return Result.ok<HousePointTransaction>(transaction);
    } catch (error) {
      // Текст ошибки БД — только в серверный лог, не в Result (BE-84)
      console.error(`${HOUSE_POINTS_AWARD_FAILED}:`, describeError(error));
      return Result.fail(HOUSE_POINTS_AWARD_FAILED);
    }
  }
}

