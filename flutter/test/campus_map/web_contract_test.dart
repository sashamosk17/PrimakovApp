import 'dart:convert';
import 'dart:io';
import 'dart:ui';

import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/app_colors.dart';
import 'package:primakov_app/features/campus_map/camera/campus_camera.dart';
import 'package:primakov_app/features/campus_map/domain/campus_map.dart';
import 'package:primakov_app/features/campus_map/domain/campus_search.dart';
import 'package:primakov_app/features/campus_map/domain/geometry.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_palette.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_projection.dart';
import 'package:primakov_app/features/campus_map/rendering/campus_scene.dart';

/// Общий контракт приложения и веб-карты: цвета и контрольные примеры, которые обязаны совпасть у обоих клиентов.
/// Обновить после намеренного изменения: `UPDATE_CONTRACT=1 flutter test test/campus_map/web_contract_test.dart`.
void main() {
  final map = CampusMap.fromJson(jsonDecode(File('assets/campus/campus_map.json').readAsStringSync()) as Map<String, dynamic>);

  void expectContract(String name, Object value) {
    final file = File('../web-map/contract/$name.json');
    final text = '${const JsonEncoder.withIndent(' ').convert(value)}\n';
    if (Platform.environment['UPDATE_CONTRACT'] == '1') file.writeAsStringSync(text);
    expect(jsonDecode(file.readAsStringSync()), jsonDecode(text), reason: 'контракт веб-карты устарел: запустите тест с UPDATE_CONTRACT=1 и проверьте веб-карту');
  }

  test('цвета веб-карты взяты из палитры приложения', () => expectContract('style', {'light': _style(CampusPalette.light), 'dark': _style(CampusPalette.dark)}));

  test('проекция, порядок отрисовки, камера и поиск дают одинаковый ответ', () {
    expectContract('samples', {
      'hash01': [for (var i = 0; i < 6; i++) [i * 7, i * 13 + 5, _n(hash01(i * 7, i * 13 + 5))]],
      'search': {
        for (final q in ['столовая', 'бассейн', 'взлет', 'стадеон', '9а', '?']) q: [for (final hit in searchCampus(map, q)) hit.object.id],
      },
      'views': [
        for (final yaw in [CampusProjection.landscapeYaw, CampusProjection.portraitYaw]) _view(map, yaw),
      ],
    });
  });
}

/// Шесть знаков: дальше ответы разных математических библиотек вправе расходиться.
double _n(double v) => double.parse(v.toStringAsFixed(6));
List<double> _p(Offset p) => [_n(p.dx), _n(p.dy)];
List<double> _r(Rect r) => [_n(r.left), _n(r.top), _n(r.right), _n(r.bottom)];

Map<String, Object?> _view(CampusMap map, double yaw) {
  final projection = CampusProjection(yaw: yaw), scene = CampusScene.build(map, projection);
  final camera = CampusCamera()..configure(viewport: yaw == 0 ? const Size(390, 844) : const Size(1280, 800), world: scene.bounds, home: scene.home);
  final home = camera.homePose;
  camera.zoomAt(const Offset(100, 200), 3);
  return {
    'yaw': yaw,
    'project': [
      for (final p in const [Offset(10, -20), Offset(-150.5, 90)]) [..._p(p), 12, ..._p(projection.project(p, 12))],
    ],
    'bounds': _r(scene.bounds),
    'home': _r(scene.home),
    'solids': scene.solids.length,
    // Порядок: у каждого здания — номер в списке и угол области; деревья между ними учтены номером
    'parts': [
      for (final (i, s) in scene.solids.indexed)
        if (s is ScenePart) [i, _n(s.bounds.left), _n(s.bounds.top), s.walls.length],
    ],
    'labels': {
      for (final l in scene.labels) l.id: {'anchor': _p(l.anchor), 'area': _r(l.area), 'tips': {for (final t in l.tips.entries) t.key.name: _p(t.value)}},
    },
    'hits': [
      for (final l in scene.labels) [..._p(l.area.center), scene.hitTest(l.area.center)],
    ],
    'camera': {'home': [..._p(home.center), _n(home.zoom)], 'zoomed': [..._p(camera.pose.center), _n(camera.zoom)]},
  };
}

String _hex(Color c) {
  final v = c.toARGB32();
  return '#${(v & 0xFFFFFF).toRadixString(16).padLeft(6, '0')}${(v >> 24).toRadixString(16).padLeft(2, '0')}';
}

Map<String, Object?> _style(CampusPalette p) => {
      'isDark': p.isDark,
      'surfaces': {for (final e in p.surfaces.entries) e.key.name: _hex(e.value)},
      'facades': {for (final e in p.facades.entries) e.key.name: _hex(e.value)},
      'frames': {for (final e in p.frames.entries) e.key.name: _hex(e.value)},
      'crowns': [for (final kind in TreeKind.values) [for (final c in p.crowns[kind]!) _hex(c)]],
      'categories': {for (final c in CampusCategory.values) c.name: _hex(p.category(c))},
      for (final (name, color) in [
        ('kerbLine', p.kerbLine), ('marking', p.marking), ('trackLine', p.trackLine), ('field', p.field), ('fieldStripe', p.fieldStripe),
        ('fieldLine', p.fieldLine), ('hardCourt', p.hardCourt), ('shadow', p.shadow), ('roof', p.roof), ('roofShade', p.roofShade),
        ('roofEdge', p.roofEdge), ('roofDetail', p.roofDetail), ('equipment', p.equipment), ('stone', p.stone), ('glass', p.glass),
        ('glassLight', p.glassLight), ('windowLit', p.windowLit), ('wallLight', p.wallLight), ('wallShade', p.wallShade),
        ('crownLight', p.crownLight), ('crownShade', p.crownShade), ('accent', p.accent), ('onAccent', p.onAccent),
        ('labelSurface', p.labelSurface), ('labelText', p.labelText), ('veil', p.veil),
      ])
        name: _hex(color),
      'labelEdge': p.labelEdge == null ? null : _hex(p.labelEdge!),
      'ui': {
        'surface': _hex(p.isDark ? AppColors.darkSurfaceContainerHigh : AppColors.surfaceContainerLowest),
        'border': _hex(p.isDark ? AppColors.darkSubtleBorder : AppColors.subtleBorder),
        'chip': _hex(p.isDark ? AppColors.darkSurfaceContainerHighest : AppColors.surfaceContainerLow),
        'text': _hex(p.isDark ? AppColors.darkOnSurface : AppColors.onSurface),
        'secondary': _hex(p.isDark ? AppColors.darkTextSecondary : AppColors.textSecondary),
      },
    };
