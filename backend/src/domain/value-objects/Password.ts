import { hash, compare } from "bcrypt";

const BCRYPT_ROUNDS = 10;

export class Password {
  private constructor(private readonly _hash: string) {}

  public get hash(): string {
    return this._hash;
  }

  /** Асинхронное сравнение — не блокирует event loop на время bcrypt. */
  public compare(plainText: string): Promise<boolean> {
    return compare(plainText, this._hash);
  }

  public static async create(plainText: string): Promise<Password> {
    return new Password(await hash(plainText, BCRYPT_ROUNDS));
  }

  public static fromHash(hash: string): Password {
    return new Password(hash);
  }
}
