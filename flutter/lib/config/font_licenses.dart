import 'package:flutter/foundation.dart';
import 'package:flutter/services.dart';

const _licenses = {
  'Inter': 'assets/fonts/Inter/OFL.txt',
  'Manrope': 'assets/fonts/Manrope/OFL.txt',
};

/// Лицензия OFL требует, чтобы её текст распространялся вместе со шрифтом.
void registerFontLicenses() => LicenseRegistry.addLicense(() async* {
      for (final MapEntry(key: font, value: path) in _licenses.entries) {
        yield LicenseEntryWithLineBreaks([font], await rootBundle.loadString(path));
      }
    });
