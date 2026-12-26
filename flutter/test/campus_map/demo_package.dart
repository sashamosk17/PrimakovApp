import 'dart:convert';
import 'dart:io';

import 'package:primakov_app/features/campus_map/domain/campus_map.dart';
import 'package:primakov_app/features/campus_map/domain/indoor.dart';
import 'package:primakov_app/features/campus_map/domain/routing.dart';

/// Тот же демо-пакет, что загружает backend, в виде ответов API (docs/campus_indoor.md).
class DemoPackage {
  DemoPackage([String path = '../backend/src/infrastructure/database/demo/demoIndoor.json']) : _json = jsonDecode(File(path).readAsStringSync()) as Map<String, dynamic>;

  /// Прежний вымышленный пакет: два корпуса, между которыми ходят только по улице, закрытая лестница и кабинет «на ремонте».
  /// На нём проверяется движок: правка демо-планов эти тесты не ломает.
  DemoPackage.twoBuildings() : this('test/fixtures/indoor_two_buildings.json');

  final Map<String, dynamic> _json;

  List<Map<String, dynamic>> get _buildings => (_json['buildings'] as List).cast();
  static List<Map<String, dynamic>> _floors(Map<String, dynamic> b) => (b['floors'] as List).cast();
  static List<Map<String, dynamic>> _spaces(Map<String, dynamic> f) => (f['spaces'] as List).cast();

  /// Ученику служебные помещения приходят без номера и названия, а в указателе их нет.
  static bool _isStaff(Map<String, dynamic> s) => s['access'] == 'staff';

  Map<String, dynamic> catalogJson() => {
        'buildings': [
          for (final b in _buildings)
            {
              'code': b['code'],
              'objectId': b['objectId'],
              'name': b['name'],
              'blocks': b['blocks'],
              'isDemo': true,
              'versionId': 'v1',
              'floors': [for (final f in _floors(b)) {'level': f['level'], 'name': f['name']}],
            },
        ],
        'spaces': [
          for (final b in _buildings)
            for (final f in _floors(b))
              for (final s in _spaces(f))
                if (!_isStaff(s) && s['type'] != 'corridor')
                  {
                    ...{for (final k in ['key', 'type', 'number', 'name', 'block', 'keywords', 'capacity', 'closed']) if (s[k] != null) k: s[k]},
                    'building': b['code'],
                    'level': f['level'],
                    if (s['number'] != null) 'roomId': 'room-${b['code']}-${s['number']}',
                  },
        ],
        'places': [
          for (final n in ((_json['graph'] as Map<String, dynamic>)['nodes'] as List).cast<Map<String, dynamic>>())
            if (n['place'] case final Map<String, dynamic> place) {...place, 'id': n['id'], 'at': n['at'], if (n['building'] != null) 'building': n['building'], 'isDemo': true},
        ],
      };

  Map<String, dynamic> graphJson() {
    final hidden = {
      for (final b in _buildings)
        for (final f in _floors(b))
          for (final s in _spaces(f))
            if (_isStaff(s)) '${b['code']}/${s['key']}',
    };
    final graph = _json['graph'] as Map<String, dynamic>;
    final nodes = [for (final n in (graph['nodes'] as List).cast<Map<String, dynamic>>()) if (!hidden.contains('${n['building']}/${n['space']}')) n];
    final ids = {for (final n in nodes) n['id']};
    return {
      'nodes': nodes,
      'edges': [for (final e in (graph['edges'] as List).cast<Map<String, dynamic>>()) if (ids.contains(e['a']) && ids.contains(e['b'])) e],
    };
  }

  Map<String, dynamic>? floorJson(String code, int level) {
    for (final b in _buildings) {
      for (final f in _floors(b)) {
        if (b['code'] != code || f['level'] != level) continue;
        return {
          ...f,
          'building': code,
          'versionId': 'v1',
          'spaces': [for (final (i, s) in _spaces(f).indexed) _isStaff(s) ? {'key': 'restricted:$i', 'type': 'service', 'polygon': s['polygon'], 'doors': <Object>[]} : s],
        };
      }
    }
    return null;
  }

  late final IndoorCatalog catalog = IndoorCatalog.fromJson(catalogJson());
  late final RouteGraph graph = RouteGraph.fromJson(graphJson());
  FloorPlan floor(String code, int level) => FloorPlan.fromJson(floorJson(code, level)!);

  static CampusMap campus() => CampusMap.fromJson(jsonDecode(File('assets/campus/campus_map.json').readAsStringSync()) as Map<String, dynamic>);
}
