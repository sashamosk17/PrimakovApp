/// Политика паролей корпоративных учёток (ACC-01) — те же правила, что на сервере
/// (`backend/src/domain/validation/passwordPolicy.ts`).
const int passwordMinLength = 10;

/// bcrypt учитывает только первые 72 байта.
const int passwordMaxLength = 72;

/// Возвращает ключ локализации первого нарушенного правила или `null`, если пароль подходит.
String? passwordPolicyViolation(String password) {
  if (password.length < passwordMinLength) return 'passwordTooShort';
  if (password.length > passwordMaxLength) return 'passwordTooLong';
  if (!RegExp(r'[A-Z]').hasMatch(password)) return 'passwordNeedsUppercase';
  if (!RegExp(r'[a-z]').hasMatch(password)) return 'passwordNeedsLowercase';
  if (!RegExp(r'[0-9]').hasMatch(password)) return 'passwordNeedsDigit';
  return null;
}
