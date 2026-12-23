import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../services/avatar_encoder.dart';

class ProfileAvatar extends StatefulWidget {
  const ProfileAvatar(
      {super.key, required this.avatarUrl, required this.fallback});

  final String? avatarUrl;
  final Widget fallback;

  @override
  State<ProfileAvatar> createState() => _ProfileAvatarState();
}

class _ProfileAvatarState extends State<ProfileAvatar> {
  static final _prefix = RegExp(r'^data:image/(png|jpeg|webp|gif);base64,');
  late Uint8List? bytes = _decode(widget.avatarUrl);

  static Uint8List? _decode(String? url) {
    if (url == null || url.length > maxAvatarLength) return null;
    final match = _prefix.firstMatch(url);
    if (match == null) return null;
    try {
      return base64Decode(url.substring(match.end));
    } on FormatException {
      return null;
    }
  }

  @override
  void didUpdateWidget(ProfileAvatar oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.avatarUrl != widget.avatarUrl) {
      bytes = _decode(widget.avatarUrl);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = bytes;
    if (data == null || data.isEmpty) return widget.fallback;
    return Image.memory(data,
        fit: BoxFit.cover,
        cacheWidth: 384,
        errorBuilder: (_, __, ___) => widget.fallback);
  }
}
