import { Email } from "../value-objects/Email";
import { Password } from "../value-objects/Password";
import { Role } from "../../shared/types";
import { ROLE_PERMISSIONS } from "../../shared/constants";

export class User {
  public updatedAt: Date;
  /** Пароль выдан администрацией и должен быть сменён при первом входе (ACC-01). */
  public mustChangePassword = false;
  /** Когда пароль последний раз менялся или сбрасывался; токены, выданные до этого, недействительны. */
  public passwordChangedAt?: Date;
  /** До какого момента действует временный пароль. */
  public tempPasswordExpiresAt?: Date;
  /** Фото есть, но не прочитано: списки его не загружают (BE-254). Такую учётку нельзя передавать в save. */
  public avatarOmitted = false;
  /** Владелец открыл телефон и Telegram другим вошедшим пользователям (BE-307). */
  public showPhone = false;
  public showTelegram = false;
  /** Отчество, если есть (BE-304). */
  public middleName?: string;

  constructor(
    public readonly id: string,
    public email: Email,
    public password: Password,
    public firstName: string,
    public lastName: string,
    public role: Role,
    public createdAt: Date,
    updatedAt?: Date,
    public isActive = true,
    public vkId?: string,
    public avatarUrl?: string,
    public twoFactorEnabled = false,
    public deletedAt?: Date,
    public groupName?: string,
    public birthDate?: string,
    public phone?: string,
    public telegram?: string,
    public house?: "NORTH" | "SOUTH" | "EAST" | "WEST",
    public isBoarding = false,
    public roomNumber?: string
  ) {
    this.updatedAt = updatedAt ?? createdAt;
  }

  /** «Фамилия Имя Отчество». */
  public get fullName(): string {
    return [this.lastName, this.firstName, this.middleName].filter(Boolean).join(" ");
  }

  public get hasAvatar(): boolean {
    return this.avatarOmitted || !!this.avatarUrl;
  }

  public isStudent(): boolean {
    return this.role === "STUDENT";
  }

  public isTeacher(): boolean {
    return this.role === "TEACHER";
  }

  public isAdmin(): boolean {
    return this.role === "ADMIN" || this.role === "SUPERADMIN";
  }

  public hasPermission(permission: string): boolean {
    return ROLE_PERMISSIONS[this.role]?.includes(permission as never) ?? false;
  }

  public verify(password: string): Promise<boolean> {
    return this.password.compare(password);
  }

  /** Версия пароля для токенов: меняется при каждой смене или сбросе пароля. */
  public get passwordVersion(): number {
    return this.passwordChangedAt?.getTime() ?? 0;
  }

  /** Временный пароль от администрации: требует смены при входе и отзывает выданные токены. */
  public issueTemporaryPassword(password: Password, expiresAt: Date, now: Date = new Date()): void {
    this.password = password;
    this.mustChangePassword = true;
    this.tempPasswordExpiresAt = expiresAt;
    this.passwordChangedAt = now;
    this.updatedAt = now;
  }

  public isTemporaryPasswordExpired(now: Date = new Date()): boolean {
    return this.mustChangePassword && !!this.tempPasswordExpiresAt && now.getTime() > this.tempPasswordExpiresAt.getTime();
  }

  public updateProfile(
    firstName?: string,
    lastName?: string,
    avatarUrl?: string,
    twoFactorEnabled?: boolean,
    birthDate?: string | null,
    phone?: string | null,
    telegram?: string | null,
    house?: "NORTH" | "SOUTH" | "EAST" | "WEST",
    isBoarding?: boolean,
    roomNumber?: string
  ): void {
    if (firstName !== undefined) this.firstName = firstName;
    if (lastName !== undefined) this.lastName = lastName;
    if (avatarUrl !== undefined) this.avatarUrl = avatarUrl;
    if (twoFactorEnabled !== undefined) this.twoFactorEnabled = twoFactorEnabled;
    if (birthDate !== undefined) this.birthDate = birthDate ?? undefined;
    if (phone !== undefined) this.phone = phone ?? undefined;
    if (telegram !== undefined) this.telegram = telegram ?? undefined;
    if (house !== undefined) this.house = house;
    if (isBoarding !== undefined) this.isBoarding = isBoarding;
    if (roomNumber !== undefined) this.roomNumber = roomNumber;
    this.updatedAt = new Date();
  }

  /** Пароль, выбранный самим пользователем: снимает требование смены и отзывает остальные токены. */
  public changePassword(newPassword: Password, now: Date = new Date()): void {
    this.password = newPassword;
    this.mustChangePassword = false;
    this.tempPasswordExpiresAt = undefined;
    this.passwordChangedAt = now;
    this.updatedAt = now;
  }

  public softDelete(): void {
    this.deletedAt = new Date();
    this.middleName = undefined;
    this.isActive = false;
    this.updatedAt = new Date();
  }

  public toggleActive(active?: boolean): void {
    this.isActive = active !== undefined ? active : !this.isActive;
    this.updatedAt = new Date();
  }

  public toJSON() {
    return {
      id: this.id,
      email: this.email.value,
      firstName: this.firstName,
      lastName: this.lastName,
      middleName: this.middleName || null,
      role: this.role,
      createdAt: this.createdAt.toISOString(),
      updatedAt: this.updatedAt.toISOString(),
      isActive: this.isActive,
      vkId: this.vkId,
      avatarUrl: this.avatarUrl,
      hasAvatar: this.hasAvatar,
      twoFactorEnabled: this.twoFactorEnabled,
      deletedAt: this.deletedAt ? this.deletedAt.toISOString() : null,
      groupName: this.groupName || null,
      birthDate: this.birthDate || null,
      phone: this.phone || null,
      telegram: this.telegram || null,
      showPhone: this.showPhone,
      showTelegram: this.showTelegram,
      house: this.house || null,
      isBoarding: this.isBoarding ?? false,
      roomNumber: this.roomNumber || null,
      mustChangePassword: this.mustChangePassword,
    };
  }
}
