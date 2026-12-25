import 'package:flutter/material.dart';

import '../config/app_colors.dart';

/// Плавное появление карточки на ровном фоне страницы: всплывает и проступает.
///
/// Прозрачность карточки потребовала бы отдельного слоя в видеопамяти на каждую: на «Главной» и «Сервисах»
/// они занимали 100 МиБ и после анимации не освобождались. Поэтому поверх карточки тает цвет фона — на вид то же самое.
class Appear extends StatefulWidget {
  const Appear({super.key, this.delay = Duration.zero, this.duration = const Duration(milliseconds: 300), required this.child});

  final Duration delay;
  final Duration duration;
  final Widget child;

  @override
  State<Appear> createState() => _AppearState();
}

class _AppearState extends State<Appear> with SingleTickerProviderStateMixin {
  late final AnimationController _time = AnimationController(vsync: this, duration: widget.delay + widget.duration);
  late final CurvedAnimation _shown = CurvedAnimation(
    parent: _time,
    curve: Interval(widget.delay.inMicroseconds / _time.duration!.inMicroseconds, 1, curve: Curves.easeOutCubic),
  );
  late final Animation<Offset> _slide = Tween(begin: const Offset(0, .05), end: Offset.zero).animate(_shown);

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _time.value = 1;
    } else if (_time.isDismissed) {
      _time.forward();
    }
  }

  @override
  void dispose() {
    _shown.dispose();
    _time.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return SlideTransition(
      position: _slide,
      child: CustomPaint(
        foregroundPainter: _Veil(_shown, isDark ? AppColors.darkBackgroundPrimary : AppColors.backgroundPrimary),
        child: widget.child,
      ),
    );
  }
}

class _Veil extends CustomPainter {
  _Veil(this.shown, this.color) : super(repaint: shown);

  final Animation<double> shown;
  final Color color;

  /// Накрывает и тень карточки, но не заходит на соседнюю: между ними 14–16 точек.
  static const double _reach = 14;

  @override
  void paint(Canvas canvas, Size size) {
    if (shown.value >= 1) return;
    canvas.drawRect((Offset.zero & size).inflate(_reach), Paint()..color = color.withValues(alpha: 1 - shown.value));
  }

  @override
  bool? hitTest(Offset position) => false;

  @override
  bool shouldRepaint(_Veil old) => old.color != color || old.shown != shown;
}
