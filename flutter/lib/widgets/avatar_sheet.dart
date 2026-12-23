import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../config/app_localizations.dart';
import '../services/avatar_encoder.dart';
import 'profile_avatar.dart';

Future<String?> pickAvatar() async {
  final file = await ImagePicker().pickImage(
    source: ImageSource.gallery,
    maxWidth: 1024,
    maxHeight: 1024,
    requestFullMetadata: false,
  );
  if (file == null) return null;
  return compute(encodeAvatar, await file.readAsBytes());
}

class AvatarSheet extends StatefulWidget {
  const AvatarSheet(
      {super.key,
      required this.current,
      required this.save,
      this.pick = pickAvatar});

  final String? current;
  final Future<String?> Function() pick;
  final Future<void> Function(String) save;

  @override
  State<AvatarSheet> createState() => _AvatarSheetState();
}

class _AvatarSheetState extends State<AvatarSheet> {
  String? preview;
  bool busy = false;
  String? error;

  Future<void> _run(Future<void> Function() action, String message) async {
    if (busy) return;
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } catch (_) {
      if (mounted) setState(() => error = message);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final en = loc.locale.languageCode == 'en';
    Future<void> save(String value) => _run(() async {
          await widget.save(value);
          if (context.mounted) Navigator.of(context).maybePop(true);
        },
            en
                ? 'Could not update photo. Try again.'
                : 'Не удалось обновить фото. Попробуйте ещё раз.');

    return SafeArea(
        child: SingleChildScrollView(
      padding: const EdgeInsets.all(24),
      child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Center(
                child: ClipRRect(
              borderRadius: BorderRadius.circular(20),
              child: SizedBox.square(
                  dimension: 128,
                  child: ProfileAvatar(
                    avatarUrl: preview ?? widget.current,
                    fallback: const Icon(Icons.person, size: 64),
                  )),
            )),
            const SizedBox(height: 16),
            if (busy) const LinearProgressIndicator(),
            if (error != null)
              Text(error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error)),
            OutlinedButton.icon(
              icon: const Icon(Icons.photo_library_outlined),
              label: Text(en ? 'Choose from gallery' : 'Выбрать из галереи'),
              onPressed: busy
                  ? null
                  : () => _run(() async {
                        final picked = await widget.pick();
                        if (mounted && picked != null) {
                          setState(() => preview = picked);
                        }
                      },
                          en
                              ? 'Could not open photo. Try another image.'
                              : 'Не удалось открыть фото. Выберите другое изображение.'),
            ),
            if (preview != null)
              FilledButton.icon(
                  icon: const Icon(Icons.check),
                  label: Text(loc.save),
                  onPressed: busy ? null : () => save(preview!)),
            if (widget.current?.isNotEmpty == true)
              TextButton.icon(
                  icon: const Icon(Icons.delete_outline),
                  label: Text(loc.delete),
                  onPressed: busy ? null : () => save('')),
          ]),
    ));
  }
}
