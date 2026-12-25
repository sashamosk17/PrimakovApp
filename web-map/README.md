# Публичная карта кампуса

Лёгкая карта для гостей: TypeScript и Canvas 2D, без фреймворков, входа и обращений к API. Решение — [ADR-001](../docs/engineering/adr-001-public-campus-map.md), цели — [performance.md](../docs/engineering/performance.md).

**Это прототип на демо-данных.** Перечень объектов гимназия не утвердила, поэтому сборку нельзя публиковать.

## Запуск

Node 22.18+.

```bash
npm ci
npm run dev            # http://localhost:5180
npm run build          # данные → тесты → типы → сборка → проверка состава и размера
npm run preview        # готовая сборка, http://127.0.0.1:5181, со сжатием
npm run test:browser   # готовая сборка в Chrome; путь — CHROME_PATH
```

## Что публикуется

Защищает состав файла, а не интерфейс: чего нет в `src/generated/campus.json`, того нельзя найти.

- `data/allowlist.json` — белый список объектов и слоёв. У каждого записан хеш содержимого: новый объект не попадёт в набор, а изменённый остановит сборку до повторного просмотра.
- `npm run data:review` показывает, что изменилось и что не публикуется.
- `scripts/public-data.mjs` копирует только перечисленные поля. Названия парковок, вместимость, ограждения, начало координат и примечания в набор не входят.
- `scripts/public-check.mjs` проверяет набор по строгой схеме и ищет запрещённые слова, секреты и чужие адреса — до сборки в данных и после неё во всех файлах `dist`.

## Устройство

| Папка `src/` | Что внутри |
| --- | --- |
| `data` | разбор набора, поиск |
| `geometry`, `projection`, `camera` | чистая математика |
| `styles` | палитра из контракта, шрифты, значки, CSS |
| `rendering` | сцена, рисование, тайлы, подписи |
| `interaction` | касания, мышь, колесо |
| `ui` | экран: карта, поиск, карточка, кнопки |

Сцену рисует рабочий поток тайлами; страница складывает готовые картинки, подписи и выбранный объект. Кадр рисуется, только когда что-то изменилось. Если рабочего потока нет, тайлы рисует сама страница. После потери видеопамяти поток и тайлы создаются заново.

**Общее с приложением** — `contract/`: `style.json` (палитры) и `samples.json` (контрольные точки проекции, камеры, порядка рисования). Их выпускает тест Flutter `test/campus_map/web_contract_test.dart`; он падает, если приложение разошлось с контрактом, а `tests/contract.test.ts` — если разошлась веб-карта. Обновить: `UPDATE_CONTRACT=1 flutter test test/campus_map/web_contract_test.dart`.

`tool/build_assets.py` вырезает из шрифтов приложения нужные буквы и значки; запускается вручную.

## Замеры

```bash
node scripts/sizes.mjs                                                 # размер: исходный, gzip, Brotli
node scripts/measure.mjs out.json canvas=http://127.0.0.1:5181/        # мобильная сеть, CPU ×4
node scripts/device.mjs out.json                                       # Chrome на планшете, настоящие касания
```

`canvasPage=` вместо `canvas=` измеряет карту без рабочего потока: это верхняя граница, потому что Chrome не замедляет поток вместе со страницей.

**Сравнение с Flutter** (снимки с одной камерой и одними данными): скопируйте `flutter/` в отдельную папку, положите туда `tool/main_guest.dart` как `lib/main_guest.dart` и данные через `tool/flutter_data.mjs`, затем

```bash
flutter build web --release -t lib/main_guest.dart --no-web-resources-cdn --dart-define=API_BASE_URL=https://api.invalid/api
node scripts/serve.mjs 5182 <копия>/build/web
node scripts/compare.mjs http://127.0.0.1:5181/ http://127.0.0.1:5182/ <папка>
```
