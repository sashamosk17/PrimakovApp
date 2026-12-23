import { campusPresence, CampusZone, distanceMeters } from "../../src/domain/value-objects/CampusZone";

const zone: CampusZone = { latitude: 55.75, longitude: 37.25, radiusMeters: 500 };
/** Один градус широты на сфере радиусом 6371 км. */
const METERS_PER_DEGREE = 111_194.93;

describe("distanceMeters", () => {
  it("ноль для одной точки", () => {
    expect(distanceMeters(zone, zone)).toBe(0);
  });

  it("градус широты — около 111,2 км", () => {
    expect(distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 1, longitude: 0 })).toBeCloseTo(METERS_PER_DEGREE, 0);
  });

  it("градус долготы на 60-й параллели вдвое короче", () => {
    const meters = distanceMeters({ latitude: 60, longitude: 0 }, { latitude: 60, longitude: 1 });

    expect(meters / METERS_PER_DEGREE).toBeCloseTo(0.5, 3);
  });

  it("считает через 180-й меридиан, а не вокруг Земли", () => {
    const meters = distanceMeters({ latitude: 0, longitude: 179.5 }, { latitude: 0, longitude: -179.5 });

    expect(meters).toBeCloseTo(METERS_PER_DEGREE, 0);
  });

  it("противоположные точки — полокружности, не NaN", () => {
    const meters = distanceMeters({ latitude: 0, longitude: 0 }, { latitude: 0, longitude: 180 });

    expect(meters / METERS_PER_DEGREE).toBeCloseTo(180, 3);
  });
});

describe("campusPresence", () => {
  const north = (meters: number) => ({
    latitude: zone.latitude + meters / METERS_PER_DEGREE,
    longitude: zone.longitude,
  });

  it.each([
    [0, "ON_CAMPUS"],
    [499, "ON_CAMPUS"],
    [501, "OFF_CAMPUS"],
    [50_000, "OFF_CAMPUS"],
  ])("%s м от центра при радиусе 500 м → %s", (meters, expected) => {
    expect(campusPresence(north(meters), zone)).toBe(expected);
  });

  it("зона не задана → UNKNOWN", () => {
    expect(campusPresence(north(0), undefined)).toBe("UNKNOWN");
  });

  it.each([
    ["нет координат", {}],
    ["null в обеих", { latitude: null, longitude: null }],
    ["только широта", { latitude: 55.75 }],
    ["только долгота", { latitude: null, longitude: 37.25 }],
  ])("%s → UNKNOWN", (_name, point) => {
    expect(campusPresence(point, zone)).toBe("UNKNOWN");
  });

  it("нулевые координаты — это координаты, а не их отсутствие", () => {
    expect(campusPresence({ latitude: 0, longitude: 0 }, zone)).toBe("OFF_CAMPUS");
  });
});
