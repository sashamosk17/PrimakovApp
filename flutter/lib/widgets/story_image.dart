import 'package:flutter/widgets.dart';

ImageProvider? storyImage(String? url) {
  if (url == null || url.isEmpty) return null;
  final uri = Uri.tryParse(url);
  if (uri != null &&
      uri.host.isNotEmpty &&
      {'http', 'https'}.contains(uri.scheme)) {
    return NetworkImage(url);
  }
  const assets = {
    'assets/images/primakov_stories.jpeg',
    'assets/images/primakov_strories2.jpeg'
  };
  return assets.contains(url) ? AssetImage(url) : null;
}
