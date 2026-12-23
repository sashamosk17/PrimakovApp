import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons/lucide_icons.dart';
import '../../config/app_localizations.dart';
import '../../config/ui_error.dart';
import '../../providers/auth_provider.dart';
import '../../providers/user_provider.dart';
import '../../utils/password_policy.dart';

/// Смена пароля. В режиме [forced] — обязательная смена временного пароля при первом входе (ACC-01):
/// уйти назад нельзя, можно только сменить пароль или выйти из аккаунта.
class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key, this.forced = false, this.temporaryPassword});

  final bool forced;

  /// Пароль, которым только что вошли; если известен — текущий пароль повторно не спрашиваем.
  final String? temporaryPassword;

  @override
  ConsumerState<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _currentPasswordController = TextEditingController();
  final _newPasswordController = TextEditingController();
  final _confirmPasswordController = TextEditingController();
  bool _obscureCurrentPassword = true;
  bool _obscureNewPassword = true;
  bool _obscureConfirmPassword = true;

  bool get _asksCurrentPassword => widget.temporaryPassword == null;

  @override
  void dispose() {
    _currentPasswordController.dispose();
    _newPasswordController.dispose();
    _confirmPasswordController.dispose();
    super.dispose();
  }

  Future<void> _changePassword() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final loc = AppLocalizations.of(context);
    final messenger = ScaffoldMessenger.of(context);

    try {
      await ref.read(profileProvider.notifier).changePassword(
            currentPassword: widget.temporaryPassword ?? _currentPasswordController.text,
            newPassword: _newPasswordController.text,
          );
      if (!mounted) return;
      messenger.showSnackBar(
        SnackBar(content: Text(loc.passwordChanged), backgroundColor: Colors.green),
      );
      // В обязательном режиме главный экран откроется сам, когда флаг смены пароля снимется
      if (!widget.forced) Navigator.of(context).pop();
    } on Exception catch (e) {
      if (!mounted) return;
      messenger.showSnackBar(
        SnackBar(
          content: Text(_changeError(loc, e)),
          backgroundColor: Colors.red,
        ),
      );
    }
  }

  String _changeError(AppLocalizations loc, Exception error) {
    if (error is! ApiFailure) return loc.translate('passwordChangeFailed');
    if (error.rateLimited) return loc.locked('passwordAttemptsLocked', error.waitMinutes);
    if (error.offline) return loc.translate('noConnection');
    // Отдельных кодов у этих отказов нет: сервер различает их текстом (ChangePasswordUseCase)
    if (error.message.contains('Current password is incorrect')) return loc.translate('currentPasswordWrong');
    if (error.message.contains('must be different')) return loc.translate('newPasswordSame');
    return loc.translate('passwordChangeFailed');
  }

  Widget _passwordField({
    required Key key,
    required TextEditingController controller,
    required String label,
    required bool obscure,
    required VoidCallback onToggle,
    required String? Function(String?) validator,
  }) {
    return TextFormField(
      key: key,
      controller: controller,
      obscureText: obscure,
      autofillHints: const [AutofillHints.newPassword],
      decoration: InputDecoration(
        labelText: label,
        border: const OutlineInputBorder(),
        prefixIcon: const Icon(LucideIcons.lock, size: 20),
        suffixIcon: IconButton(
          tooltip: AppLocalizations.of(context).translate(obscure ? 'showPassword' : 'hidePassword'),
          icon: Icon(obscure ? LucideIcons.eyeOff : LucideIcons.eye, size: 20),
          onPressed: onToggle,
        ),
      ),
      validator: validator,
    );
  }

  @override
  Widget build(BuildContext context) {
    final loc = AppLocalizations.of(context);
    final isLoading = ref.watch(profileLoadingProvider);

    final form = Padding(
      padding: const EdgeInsets.all(16.0),
      child: Form(
        key: _formKey,
        child: ListView(
          children: [
            Text(
              widget.forced ? loc.forcedPasswordChangeHint : loc.changePasswordHint,
              style: TextStyle(fontSize: 14, color: Theme.of(context).colorScheme.onSurfaceVariant),
            ),
            const SizedBox(height: 24),
            if (_asksCurrentPassword) ...[
              _passwordField(
                key: const Key('currentPasswordField'),
                controller: _currentPasswordController,
                label: loc.currentPassword,
                obscure: _obscureCurrentPassword,
                onToggle: () => setState(() => _obscureCurrentPassword = !_obscureCurrentPassword),
                validator: (value) => (value == null || value.isEmpty) ? loc.enterCurrentPassword : null,
              ),
              const SizedBox(height: 16),
            ],
            _passwordField(
              key: const Key('newPasswordField'),
              controller: _newPasswordController,
              label: loc.newPassword,
              obscure: _obscureNewPassword,
              onToggle: () => setState(() => _obscureNewPassword = !_obscureNewPassword),
              validator: (value) {
                final violation = passwordPolicyViolation(value ?? '');
                if (violation != null) return loc.translate(violation);
                final current = widget.temporaryPassword ?? _currentPasswordController.text;
                return value == current ? loc.translate('newPasswordSame') : null;
              },
            ),
            const SizedBox(height: 16),
            _passwordField(
              key: const Key('confirmPasswordField'),
              controller: _confirmPasswordController,
              label: loc.confirmNewPassword,
              obscure: _obscureConfirmPassword,
              onToggle: () => setState(() => _obscureConfirmPassword = !_obscureConfirmPassword),
              validator: (value) => value != _newPasswordController.text ? loc.passwordsDoNotMatch : null,
            ),
            const SizedBox(height: 8),
            Text(loc.passwordRules, style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.onSurfaceVariant)),
            const SizedBox(height: 32),
            SizedBox(
              width: double.infinity,
              child: ElevatedButton(
                key: const Key('changePasswordSubmit'),
                onPressed: isLoading ? null : _changePassword,
                style: ElevatedButton.styleFrom(padding: const EdgeInsets.symmetric(vertical: 16)),
                child: isLoading
                    ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                    : Text(widget.forced ? loc.saveAndContinue : loc.changePasswordTitle),
              ),
            ),
            if (widget.forced) ...[
              const SizedBox(height: 12),
              TextButton(
                onPressed: isLoading ? null : () => ref.read(authProvider.notifier).logout(),
                child: Text(loc.logout),
              ),
            ],
          ],
        ),
      ),
    );

    return PopScope(
      canPop: !widget.forced,
      child: Scaffold(
        appBar: AppBar(
          automaticallyImplyLeading: !widget.forced,
          title: Text(widget.forced ? loc.forcedPasswordChangeTitle : loc.changePasswordTitle),
        ),
        body: form,
      ),
    );
  }
}
