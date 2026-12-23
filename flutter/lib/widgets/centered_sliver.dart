import 'dart:math';

import 'package:flutter/widgets.dart';

/// Ширина колонки с карточками на планшете и ПК.
const double contentMaxWidth = 760;

/// Ограничивает ширину содержимого, оставляя прокрутку на всю ширину окна.
class CenteredSliver extends StatelessWidget {
  const CenteredSliver({super.key, required this.sliver, this.maxWidth = contentMaxWidth});

  final Widget sliver;
  final double maxWidth;

  @override
  Widget build(BuildContext context) {
    final side = max(0.0, (MediaQuery.sizeOf(context).width - maxWidth) / 2);
    return SliverPadding(padding: EdgeInsets.symmetric(horizontal: side), sliver: sliver);
  }
}
