import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../models/api_models.dart';
import '../providers/user_provider.dart';
import 'profile_avatar.dart';

/// Фото другого пользователя. Списки присылают только `hasAvatar`, поэтому картинка
/// загружается отдельно, когда строка видна; до загрузки и при ошибке — [fallback].
class UserAvatar extends ConsumerWidget {
  const UserAvatar({super.key, required this.user, required this.fallback});

  final User user;
  final Widget fallback;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    if (user.avatarUrl?.isNotEmpty ?? false) {
      return ProfileAvatar(avatarUrl: user.avatarUrl, fallback: fallback);
    }
    if (!user.hasAvatar) return fallback;
    final bytes = ref.watch(userAvatarProvider(user.id)).valueOrNull;
    if (bytes == null || bytes.isEmpty) return fallback;
    return Image.memory(
      bytes,
      fit: BoxFit.cover,
      cacheWidth: 384,
      gaplessPlayback: true,
      errorBuilder: (_, __, ___) => fallback,
    );
  }
}
