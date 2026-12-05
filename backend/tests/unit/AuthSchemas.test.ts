import { loginSchema, changePasswordSchema } from '../../src/domain/validation/authSchemas';

// Самостоятельная регистрация закрыта (ACC-01), поэтому registerSchema удалена.
// Политика паролей проверяется в PasswordLifecycle.test.ts; при входе длину пароля не проверяем —
// неверный пароль любой длины даёт одинаковый ответ 401.

describe('Auth Validation Schemas', () => {
  describe('loginSchema', () => {
    it('should accept valid login data', () => {
      const result = loginSchema.safeParse({
        email: 'test@example.com',
        password: 'password123',
      });
      expect(result.success).toBe(true);
    });

    it('should reject invalid email', () => {
      const result = loginSchema.safeParse({
        email: 'not-an-email',
        password: 'password123',
      });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0].message).toContain('Invalid email format');
      }
    });

    it('should reject missing email', () => {
      const result = loginSchema.safeParse({
        password: 'password123',
      });
      expect(result.success).toBe(false);
    });

    it('should reject missing password', () => {
      const result = loginSchema.safeParse({
        email: 'test@example.com',
      });
      expect(result.success).toBe(false);
    });
  });

  describe('changePasswordSchema', () => {
    it('should accept a strong new password', () => {
      const result = changePasswordSchema.safeParse({
        currentPassword: 'TempPass2026',
        newPassword: 'StrongPass123',
      });
      expect(result.success).toBe(true);
    });

    it.each([
      ['weakpass123', 'uppercase'],
      ['WEAKPASS123', 'lowercase'],
      ['WeakPassword', 'number'],
      ['Pass1', '10 characters'],
    ])('should reject new password %s (%s)', (newPassword, message) => {
      const result = changePasswordSchema.safeParse({ currentPassword: 'TempPass2026', newPassword });
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues.some((e) => e.message.includes(message))).toBe(true);
      }
    });

    it('should reject missing current password', () => {
      const result = changePasswordSchema.safeParse({ newPassword: 'StrongPass123' });
      expect(result.success).toBe(false);
    });
  });
});
