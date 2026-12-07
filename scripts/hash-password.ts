import { hashPassword } from "../src/lib/password";

const password = process.argv[2];

if (!password) {
  console.error("用法：pnpm exec tsx scripts/hash-password.ts <你的密码>");
  process.exit(1);
}

console.log(hashPassword(password));
