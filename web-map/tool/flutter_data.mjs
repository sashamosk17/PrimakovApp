// node tool/flutter_data.mjs <campus_map.json в копии flutter/> — публичный набор в виде, который понимает приложение: пустые значения вместо неопубликованных полей.
import { readFileSync, writeFileSync } from 'node:fs';

const map = JSON.parse(readFileSync(new URL('../src/generated/campus.json', import.meta.url)));
const parking = map.parking.map((lot, i) => ({ id: `p${i}`, name: { ru: 'Парковка', en: 'Parking' }, confidence: 'low', capacity: [0, 0], ...lot }));
writeFileSync(process.argv[2], JSON.stringify({ fences: [], ...map, parking }));
