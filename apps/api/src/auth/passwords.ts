import bcrypt from "bcryptjs";

const ROUNDS = 10;

export function hashPassword(password: string) {
  return bcrypt.hash(password, ROUNDS);
}

export function passwordMatches(password: string, hash: string) {
  return bcrypt.compare(password, hash);
}
