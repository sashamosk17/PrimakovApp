import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../config/app_localizations.dart';
import '../../../widgets/centered_sliver.dart';
import 'room_schedule_view.dart';

/// Расписание одного кабинета отдельным экраном: с урока оно открывается без карты.
class RoomScheduleScreen extends StatelessWidget {
  const RoomScheduleScreen({super.key, required this.roomId, required this.number, this.date});

  final String roomId;
  final String number;

  /// День, на котором открыть; без него — сегодня.
  final DateTime? date;

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: Text(AppLocalizations.of(context).translate('lessonRoom').replaceAll('{x}', number))),
        body: SafeArea(
          child: SingleChildScrollView(
            padding: const EdgeInsets.fromLTRB(16, 8, 8, 16),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: contentMaxWidth),
                // Свой день: открытая под этим экраном карта от него не зависит
                child: ProviderScope(
                  overrides: [
                    roomDayProvider.overrideWith((_) => switch (date) { final d? => DateTime.utc(d.year, d.month, d.day), null => null }),
                  ],
                  child: RoomScheduleView(roomId: roomId),
                ),
              ),
            ),
          ),
        ),
      );
}
