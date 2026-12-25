import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:primakov_app/config/font_licenses.dart';

void main() {
  testWidgets('на странице лицензий есть тексты лицензий обоих шрифтов', (tester) async {
    registerFontLicenses();
    final entries = await tester.runAsync(() => LicenseRegistry.licenses.toList());
    for (final font in ['Inter', 'Manrope']) {
      final text = entries!.where((e) => e.packages.contains(font)).expand((e) => e.paragraphs).map((p) => p.text).join('\n');
      expect(text, contains('The $font Project Authors'));
      expect(text, contains('SIL OPEN FONT LICENSE'));
    }
  });
}
