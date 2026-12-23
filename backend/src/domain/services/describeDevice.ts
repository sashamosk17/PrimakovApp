export interface DeviceDescription {
  device: string;
  platform: string;
}

/** Длиннее настоящие User-Agent не бывают; остаток не разбираем. */
const MAX_USER_AGENT_LENGTH = 512;

/** Порядок важен: Edge, Яндекс Браузер и Opera пишут в заголовок и Chrome, а Chrome — и Safari. */
const APPS: Array<[RegExp, string]> = [
  [/Dart\//, "Мобильное приложение"],
  [/Edg(A|iOS)?\//, "Edge"],
  [/YaBrowser\//, "Яндекс Браузер"],
  [/OPR\//, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

/** Порядок важен: iPhone пишет «like Mac OS X», Android — Linux. */
const PLATFORMS: Array<[RegExp, string]> = [
  [/iPhone|iPad/, "iOS"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Mac OS X/, "macOS"],
  [/Linux/, "Linux"],
];

/** Подпись устройства только из известных значений: сам User-Agent не хранится и не показывается (BE-164). */
export function describeDevice(userAgent: string | undefined): DeviceDescription {
  const header = (userAgent ?? "").slice(0, MAX_USER_AGENT_LENGTH);
  const find = (known: Array<[RegExp, string]>) => known.find(([pattern]) => pattern.test(header))?.[1];
  const app = find(APPS);
  const platform = find(PLATFORMS);
  const device = [app, platform].filter(Boolean).join(", ") || "Неизвестное устройство";
  return { device, platform: platform ?? "unknown" };
}
