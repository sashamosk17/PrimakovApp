import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../config/app_colors.dart';
import '../../config/app_localizations.dart';
import '../../config/app_spacing.dart';
import '../../config/ui_error.dart';
import '../../models/api_models.dart';
import '../../providers/request_provider.dart';
import '../../providers/room_provider.dart';
import '../../widgets/tap_target.dart';
import 'request_style.dart';

class RequestForm extends ConsumerStatefulWidget {
  const RequestForm({super.key, required this.onSent});

  final VoidCallback onSent;

  @override
  ConsumerState<RequestForm> createState() => _RequestFormState();
}

class _RequestFormState extends ConsumerState<RequestForm> with AutomaticKeepAliveClientMixin {
  // Новый ключ после отправки собирает поля заново, без старых значений и ошибок
  var _formKey = GlobalKey<FormState>();
  final _title = TextEditingController();
  final _details = TextEditingController();
  RequestType _type = RequestType.IT;
  RequestPriority _priority = RequestPriority.MEDIUM;
  String? _roomId;
  bool _sending = false;

  /// Черновик не пропадает при переходе в «Мои заявки».
  @override
  bool get wantKeepAlive => true;

  @override
  void dispose() {
    _title.dispose();
    _details.dispose();
    super.dispose();
  }

  /// Выбранный кабинет, пока он есть в справочнике.
  String? _knownRoom(List<Room>? rooms) => (rooms ?? const []).any((r) => r.id == _roomId) ? _roomId : null;

  Future<void> _send() async {
    if (_sending || !_formKey.currentState!.validate()) return;
    FocusScope.of(context).unfocus();
    setState(() => _sending = true);
    try {
      await ref.read(requestProvider.notifier).createRequest(
            title: _title.text.trim(),
            description: _details.text.trim(),
            type: _type,
            priority: _priority,
            roomId: _knownRoom(ref.read(roomProvider).rooms),
          );
    } catch (e) {
      if (!mounted) return;
      setState(() => _sending = false);
      final message = uiError(e) == rateLimit
          ? errorText(context, rateLimit)
          : AppLocalizations.of(context).translate('reqSendFailed');
      ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(message)));
      return;
    }
    if (!mounted) return;
    _title.clear();
    _details.clear();
    setState(() {
      _formKey = GlobalKey<FormState>();
      _type = RequestType.IT;
      _priority = RequestPriority.MEDIUM;
      _roomId = null;
      _sending = false;
    });
    widget.onSent();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final loc = AppLocalizations.of(context);
    final side = requestSidePadding(context);

    // Пока заявка уходит, правки и выход потерялись бы молча
    return PopScope(
      canPop: !_sending,
      child: AbsorbPointer(
        absorbing: _sending,
        child: SafeArea(
          top: false,
          child: Form(
            key: _formKey,
            child: Column(
              children: [
                Expanded(
                  // Не ListView: поле за краем экрана должно остаться в проверке формы
                  child: SingleChildScrollView(
                    padding: EdgeInsets.fromLTRB(side, AppSpacing.md, side, AppSpacing.md),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        _Label(loc.translate('reqType'), first: true),
                        Row(
                          children: [
                            for (final type in RequestType.values) ...[
                              if (type.index > 0) const SizedBox(width: 10),
                              Expanded(child: _typeCard(type)),
                            ],
                          ],
                        ),
                        _Label(loc.translate('reqTitle')),
                        TextFormField(
                          controller: _title,
                          maxLength: 200,
                          textInputAction: TextInputAction.next,
                          textCapitalization: TextCapitalization.sentences,
                          decoration: _decoration(loc.translate('reqExample${_type.name}')),
                          validator: (value) => (value ?? '').trim().isEmpty ? loc.translate('reqTitleRequired') : null,
                        ),
                        _Label(loc.translate('reqRoom'), optional: true),
                        _roomField(),
                        _Label(loc.translate('reqDetails'), optional: true),
                        TextFormField(
                          controller: _details,
                          minLines: 3,
                          maxLines: 6,
                          maxLength: 2000,
                          textCapitalization: TextCapitalization.sentences,
                          decoration: _decoration(loc.translate('reqDetailsHint')),
                        ),
                        _Label(loc.translate('reqPriority')),
                        Row(
                          children: [
                            for (final priority in RequestPriority.values) ...[
                              if (priority.index > 0) const SizedBox(width: 8),
                              Expanded(child: _priorityChip(priority)),
                            ],
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                // Кнопка закреплена: она видна и на маленьком экране, и над клавиатурой
                Padding(
                  padding: EdgeInsets.fromLTRB(side, 8, side, 12),
                  child: _sendButton(),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Widget _sendButton() {
    final colors = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    return SizedBox(
      width: double.infinity,
      height: 52,
      child: ElevatedButton(
        onPressed: _sending ? null : _send,
        style: ElevatedButton.styleFrom(
          backgroundColor: colors.primary,
          foregroundColor: dark ? AppColors.darkOnPrimary : AppColors.onPrimary,
          elevation: 0,
          // Отступы темы не помещаются в высоту 52 и срезают текст
          padding: EdgeInsets.zero,
        ),
        child: _sending
            ? const SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2))
            : Text(
                AppLocalizations.of(context).translate('reqSend'),
                style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
              ),
      ),
    );
  }

  Widget _roomField() {
    final loc = AppLocalizations.of(context);
    final state = ref.watch(roomProvider);
    final rooms = state.rooms;
    if (rooms == null && state.failure != null) {
      return Align(
        alignment: Alignment.centerLeft,
        child: TextButton(
          onPressed: state.isLoading ? null : () => ref.read(roomProvider.notifier).fetchRooms(),
          child: Text(loc.translate('reqRoomsFailed')),
        ),
      );
    }
    final selected = _knownRoom(rooms);
    return DropdownButtonFormField<String>(
      // Кабинет пропал из справочника: поле собирается заново, без него
      key: ValueKey(selected == _roomId),
      initialValue: selected,
      isExpanded: true,
      menuMaxHeight: 400,
      style: TextStyle(fontFamily: 'Inter', fontSize: 16, color: Theme.of(context).colorScheme.onSurface),
      borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
      decoration: _decoration(loc.translate('reqRoomHint')),
      items: [
        DropdownMenuItem(child: Text(loc.translate('reqRoomNone'))),
        for (final room in rooms ?? const <Room>[])
          DropdownMenuItem(
            value: room.id,
            child: Text(
              room.name == null ? room.number : '${room.number} — ${room.name}',
              overflow: TextOverflow.ellipsis,
            ),
          ),
      ],
      onChanged: (value) => setState(() => _roomId = value),
    );
  }

  InputDecoration _decoration(String hint) {
    final colors = Theme.of(context).colorScheme;
    final dark = Theme.of(context).brightness == Brightness.dark;
    OutlineInputBorder border(Color color, [double width = 1]) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(AppSpacing.radiusInput),
          borderSide: BorderSide(color: color, width: width),
        );
    final line = dark ? AppColors.darkBorderPrimary : AppColors.surfaceContainerHighest;
    return InputDecoration(
      hintText: hint,
      hintStyle: TextStyle(color: requestSecondary(context), fontWeight: FontWeight.w400),
      counterText: '',
      filled: true,
      fillColor: Theme.of(context).cardTheme.color,
      border: border(line),
      enabledBorder: border(line),
      focusedBorder: border(colors.primary, 2),
      errorBorder: border(colors.error),
      focusedErrorBorder: border(colors.error, 2),
      contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
    );
  }

  BoxDecoration _choice(bool selected, Color background, double radius) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return BoxDecoration(
      color: selected ? background : Theme.of(context).cardTheme.color,
      borderRadius: BorderRadius.circular(radius),
      border: Border.all(
        width: 2,
        color: selected
            ? Theme.of(context).colorScheme.primary
            : (dark ? AppColors.darkBorderPrimary : AppColors.surfaceContainerHighest),
      ),
    );
  }

  Widget _typeCard(RequestType type) {
    final tone = typeTone(context, type);
    final selected = _type == type;
    return TapTarget(
      selected: selected,
      fill: true,
      radius: AppSpacing.radiusTile,
      onTap: () => setState(() => _type = type),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14, horizontal: 6),
        decoration: _choice(selected, tone.background, AppSpacing.radiusTile),
        child: Column(
          children: [
            Icon(tone.icon, size: 26, color: tone.color),
            const SizedBox(height: 8),
            _ChoiceText('reqType${type.name}', selected: selected),
          ],
        ),
      ),
    );
  }

  Widget _priorityChip(RequestPriority priority) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    final selected = _priority == priority;
    return TapTarget(
      selected: selected,
      fill: true,
      onTap: () => setState(() => _priority = priority),
      child: Container(
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 6),
        decoration: _choice(selected, dark ? AppColors.darkPastelRed : AppColors.pastelRed, 12),
        child: _ChoiceText('reqPriority${priority.name}', selected: selected),
      ),
    );
  }
}

class _ChoiceText extends StatelessWidget {
  const _ChoiceText(this.name, {required this.selected});

  final String name;
  final bool selected;

  @override
  Widget build(BuildContext context) => FittedBox(
        fit: BoxFit.scaleDown,
        child: Text(
          AppLocalizations.of(context).translate(name),
          style: TextStyle(
            fontFamily: 'Inter',
            fontSize: 13,
            fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
            color: Theme.of(context).colorScheme.onSurface,
          ),
        ),
      );
}

class _Label extends StatelessWidget {
  const _Label(this.text, {this.optional = false, this.first = false});

  final String text;
  final bool optional;
  final bool first;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(top: first ? 0 : 20, bottom: 8),
        child: Text.rich(
          TextSpan(
            text: text,
            children: [
              if (optional)
                TextSpan(
                  text: '  ${AppLocalizations.of(context).translate('reqOptional')}',
                  style: TextStyle(fontSize: 13, fontWeight: FontWeight.w400, color: requestSecondary(context)),
                ),
            ],
          ),
          style: TextStyle(
            fontFamily: 'Manrope',
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: Theme.of(context).colorScheme.onSurface,
          ),
        ),
      );
}
