import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/features/campus_map/domain/indoor.dart';
import 'package:primakov_app/features/campus_map/domain/map_point.dart';
import 'package:primakov_app/features/campus_map/domain/routing.dart';
import 'package:primakov_app/features/campus_map/state/campus_navigation.dart';

import 'demo_package.dart';

void main() {
  final demo = DemoPackage.twoBuildings();
  late CampusNavigation nav;
  IndoorSpace room(String number, [String building = 'DEMO-1']) => demo.catalog.spaces.firstWhere((s) => s.building == building && s.number == number);

  setUp(() => nav = CampusNavigation()..updateData(catalog: demo.catalog, graph: demo.graph));

  test('стадии: обзор → корпус → внутри → этаж → помещение и обратно по одной', () {
    expect(nav.stage, MapStage.overview);
    nav.selectObject('school-1-7');
    expect(nav.stage, MapStage.building);
    nav.enter(demo.catalog.buildingOfObject('school-1-7')!);
    expect((nav.stage, nav.level), (MapStage.indoor, 1));
    nav.setLevel(2);
    expect(nav.stage, MapStage.floor);
    nav.selectSpace(room('205'));
    expect(nav.stage, MapStage.room);
    for (final stage in [MapStage.floor, MapStage.building, MapStage.overview]) {
      expect(nav.back(), isTrue);
      expect(nav.stage, stage);
    }
    expect(nav.back(), isFalse);
  });

  test('помещение из поиска открывает свой корпус и этаж, даже если открыт другой', () {
    nav.enter(demo.catalog.building('DEMO-1')!);
    nav.selectSpace(room('201', 'DEMO-2'));
    expect((nav.building!.code, nav.level, nav.objectId), ('DEMO-2', 2, 'sports'));
  });

  test('смена этажа снимает выбор помещения, несуществующий этаж не открывается', () {
    nav.selectSpace(room('205'));
    nav.setLevel(1);
    expect(nav.space, isNull);
    nav.setLevel(9);
    expect(nav.level, 1);
  });

  test('маршрут: «Сюда», выбор начала, обзор, движение по этапам переключает этаж и корпус', () {
    nav.setStop(RouteField.to, SpacePoint(room('203', 'DEMO-2')));
    expect(nav.stage, MapStage.routePlanning);
    expect(nav.picking, RouteField.from, reason: 'начало спрашивается сразу');
    nav.selectSpace(room('205'));
    expect(nav.stage, MapStage.routePreview);
    expect(nav.isDemoRoute, isTrue);
    expect((nav.isWholeRoute, nav.building), (true, null), reason: 'путь по территории сначала виден целиком');
    nav.start();
    expect(nav.stage, MapStage.navigation);
    expect((nav.building!.code, nav.level), ('DEMO-1', 2));
    nav.goToStep(2);
    expect(nav.building, isNull, reason: 'этап по улице');
    nav.goToStep(4);
    expect((nav.building!.code, nav.level), ('DEMO-2', 2));
    nav.goToStep(5);
    expect(nav.stepIndex, 4);
    nav.back();
    expect(nav.stage, MapStage.routePreview);
    nav.back();
    expect(nav.stage, isNot(MapStage.routePreview));
    expect(nav.isRouting, isFalse);
  });

  test('переключение этажа во время маршрута показывает этап этого этажа', () {
    nav
      ..setStop(RouteField.from, SpacePoint(room('101')))
      ..setStop(RouteField.to, SpacePoint(room('301')));
    expect(nav.step!.floor!.level, 1);
    nav.setLevel(3);
    expect(nav.step!.floor!.level, 3);
  });

  test('одно место с двух концов: остаётся последнее выбранное', () {
    nav
      ..setStop(RouteField.to, SpacePoint(room('101')))
      ..setStop(RouteField.from, SpacePoint(room('101')));
    expect((nav.from, nav.to), (SpacePoint(room('101')), null));
  });

  test('без лестниц во втором корпусе — объяснение, а не пустота', () {
    nav
      ..setStop(RouteField.from, SpacePoint(room('101', 'DEMO-2')))
      ..setStop(RouteField.to, SpacePoint(room('201', 'DEMO-2')))
      ..setAvoidStairs(true);
    expect((nav.stage, nav.problem), (MapStage.routePlanning, RouteProblem.onlyStairs));
  });

  test('закрытое помещение — причина названа', () {
    final closed = demo.catalog.spaces.firstWhere((s) => s.isClosed);
    nav
      ..setStop(RouteField.from, SpacePoint(room('205')))
      ..setStop(RouteField.to, SpacePoint(closed));
    expect(nav.problem, RouteProblem.closedPlace);
  });

  test('план сняли с публикации: открытое закрывается без ошибок', () {
    nav
      ..selectSpace(room('205'))
      ..updateData(catalog: IndoorCatalog.empty);
    expect(nav.stage, MapStage.building);
  });

  test('новый маршрут начинается от главного входа, конец спрашивается сразу', () {
    nav.plan();
    expect((nav.from, nav.picking), (PlacePoint(demo.catalog.mainEntrance!), RouteField.to));
    nav.setStop(RouteField.to, BuildingPoint(demo.catalog.building('DEMO-2')!));
    expect(nav.stage, MapStage.routePreview);
    expect(nav.isDemoRoute, isTrue);
  });

  test('схема проходов пришла после выбора концов — путь сразу показан', () {
    final late = CampusNavigation()..updateData(catalog: demo.catalog);
    addTearDown(late.dispose);
    late
      ..plan()
      ..setStop(RouteField.to, SpacePoint(room('205')));
    expect(late.route, isNull);
    late.updateData(graph: demo.graph);
    expect((late.isWholeRoute, late.stage), (true, MapStage.routePreview));
  });

  test('главного входа нет в данных — начало выбирает человек', () {
    nav
      ..updateData(catalog: IndoorCatalog(buildings: demo.catalog.buildings, spaces: demo.catalog.spaces))
      ..plan();
    expect((nav.from, nav.picking), (null, RouteField.from));
  });

  test('дошли: маршрут закрыт, остаётся карточка места', () {
    nav
      ..setStop(RouteField.from, PlacePoint(demo.catalog.mainEntrance!))
      ..setStop(RouteField.to, SpacePoint(room('205')))
      ..start()
      ..finish();
    expect((nav.isRouting, nav.stage, nav.space?.number), (false, MapStage.room, '205'));
    nav
      ..plan(from: SpacePoint(room('205')))
      ..setStop(RouteField.to, PlacePoint(demo.catalog.mainEntrance!))
      ..finish();
    expect((nav.stage, nav.place?.id, nav.building), (MapStage.building, 'main', null));
    expect(nav.back(), isTrue);
    expect(nav.stage, MapStage.overview);
  });

  test('из навигации можно вернуться ко всему пути и продолжить', () {
    nav
      ..plan(to: SpacePoint(room('205')))
      ..setStop(RouteField.from, PlacePoint(demo.catalog.mainEntrance!))
      ..start()
      ..goToStep(1)
      ..stop();
    expect((nav.stage, nav.isWholeRoute, nav.building), (MapStage.routePreview, true, null));
    nav.goToStep(1);
    expect((nav.isWholeRoute, nav.building?.code), (false, 'DEMO-1'));
  });

  test('концы маршрута исчезли из данных — маршрут не строится по старым', () {
    nav
      ..plan(to: BuildingPoint(demo.catalog.building('DEMO-2')!))
      ..setStop(RouteField.from, PlacePoint(demo.catalog.mainEntrance!))
      ..updateData(catalog: IndoorCatalog.empty);
    expect((nav.route, nav.from, nav.to), (null, null, null));
  });
}
