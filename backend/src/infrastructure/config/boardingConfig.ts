import { assertBoardingHours, BoardingHours, DEFAULT_BOARDING_HOURS } from '../../application/boarding/curfewClock';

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
