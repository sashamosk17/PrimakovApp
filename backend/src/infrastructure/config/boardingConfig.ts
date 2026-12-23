import { assertBoardingHours, BoardingHours, DEFAULT_BOARDING_HOURS } from '../../application/boarding/curfewClock';
import { CampusZone } from '../../domain/value-objects/CampusZone';

// Часы пансиона по Москве; BOARDING_EVENING_CHECK_IN_FROM — с какого времени отметка считается вечерней (BE-137).
// Неверное значение — исключение; до старта сервера его показывает validateEnvironment.
export const getBoardingHours = (): BoardingHours => {
  const hours = {
    ...DEFAULT_BOARDING_HOURS,
    eveningCheckInFrom: process.env.BOARDING_EVENING_CHECK_IN_FROM || DEFAULT_BOARDING_HOURS.eveningCheckInFrom,
  };
  assertBoardingHours(hours);
  return hours;
};

const DECIMAL = /^-?\d+(\.\d+)?$/;

const readNumber = (name: string, raw: string, min: number, max: number): number => {
  const value = DECIMAL.test(raw) ? Number(raw) : NaN;
  if (!(value >= min && value <= max)) {
    throw new Error(`${name} must be a number from ${min} to ${max}`);
  }
  return value;
};

// Зона кампуса для пометы отметок (BE-137). Не задана — undefined, все отметки получают UNKNOWN.
export const getCampusZone = (): CampusZone | undefined => {
  const { CAMPUS_LATITUDE: latitude, CAMPUS_LONGITUDE: longitude, CAMPUS_RADIUS_METERS: radius } = process.env;
  if (!latitude && !longitude && !radius) return undefined;
  if (!latitude || !longitude || !radius) {
    throw new Error('CAMPUS_LATITUDE, CAMPUS_LONGITUDE and CAMPUS_RADIUS_METERS: set all three or none');
  }
  return {
    latitude: readNumber('CAMPUS_LATITUDE', latitude, -90, 90),
    longitude: readNumber('CAMPUS_LONGITUDE', longitude, -180, 180),
    radiusMeters: readNumber('CAMPUS_RADIUS_METERS', radius, 1, 10_000),
  };
};
