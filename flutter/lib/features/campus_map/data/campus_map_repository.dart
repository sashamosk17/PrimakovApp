import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../domain/campus_map.dart';

/// Карта лежит в приложении и открывается без сети.
/// Чтобы брать её с сервера, достаточно заменить этот провайдер.
final campusMapProvider = FutureProvider<CampusMap>((ref) async {
  // loadString ради 150 КБ поднимал бы отдельный изолят
  final data = await rootBundle.load('assets/campus/campus_map.json');
  return CampusMap.fromJson(jsonDecode(utf8.decode(Uint8List.sublistView(data))) as Map<String, dynamic>);
});
