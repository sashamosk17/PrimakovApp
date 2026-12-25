// Гостевая карта на Flutter Web для сравнения с Canvas-картой. В сборку приложения не входит, порядок запуска — web-map/README.md.
import 'dart:js_interop';
import 'dart:js_interop_unsafe';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'config/app_localizations.dart';
import 'config/app_theme.dart';
import 'features/campus_map/camera/campus_camera.dart';
import 'features/campus_map/data/indoor_repository.dart';
import 'features/campus_map/domain/indoor.dart';
import 'features/campus_map/ui/campus_map_screen.dart';
import 'features/campus_map/ui/campus_map_view.dart';

CampusMapViewState? _find() {
  CampusMapViewState? found;
  void visit(Element e) {
    if (e is StatefulElement && e.state is CampusMapViewState) { found = e.state as CampusMapViewState; return; }
    e.visitChildren(visit);
  }
  WidgetsBinding.instance.rootElement?.visitChildren(visit);
  return found;
}

void main() {
  runApp(ProviderScope(overrides: [indoorCatalogProvider.overrideWith((ref) async => IndoorCatalog.empty)], child: const _App()));
  globalContext['mapSharp'] = (() => (_find()?.isSceneVisible ?? false) && _find()!.sceneCache.isSharp).toJS;
  globalContext['mapVisible'] = (() => _find()?.isSceneVisible ?? false).toJS;
  globalContext['mapPose'] = (() { final p = _find()!.camera.pose; return '${p.center.dx} ${p.center.dy} ${p.zoom}'; }).toJS;
  globalContext['setMapPose'] = ((double x, double y, double z) { _find()!.camera.pose = CameraPose(Offset(x, y), z); }).toJS;
}

class _App extends StatelessWidget {
  const _App();
  @override
  Widget build(BuildContext context) => MaterialApp(
        theme: AppTheme.lightTheme,
        darkTheme: AppTheme.darkTheme,
        locale: const Locale('ru'),
        supportedLocales: const [Locale('ru'), Locale('en')],
        localizationsDelegates: const [AppLocalizations.delegate, GlobalMaterialLocalizations.delegate, GlobalWidgetsLocalizations.delegate, GlobalCupertinoLocalizations.delegate],
        home: const CampusMapScreen(),
      );
}
