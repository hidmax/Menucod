import { randomBytes } from "node:crypto";

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Не задана переменная окружения ${name}. Проверьте .env.`);
  }
  return value;
}

async function seedOwner(): Promise<void> {
  const email = requireEnv("SEED_OWNER_EMAIL").toLowerCase();
  const password = requireEnv("SEED_OWNER_PASSWORD");
  const name = process.env.SEED_OWNER_NAME?.trim() || "Владелец платформы";

  if (password.length < 10) {
    throw new Error("SEED_OWNER_PASSWORD должен содержать минимум 10 символов.");
  }

  if (process.env.NODE_ENV === "production" && password === "change-me-in-production") {
    throw new Error("Нельзя создавать production-OWNER с паролем по умолчанию.");
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const resetPassword = process.env.SEED_OWNER_RESET_PASSWORD === "true";

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    await prisma.user.update({
      where: { id: existing.id },
      data: {
        name,
        globalRole: "OWNER",
        deletedAt: null,
        ...(resetPassword ? { passwordHash } : {}),
      },
    });

    console.log(
      `OWNER уже существует: ${email}. ${
        resetPassword
          ? "Пароль сброшен."
          : "Пароль не изменён (SEED_OWNER_RESET_PASSWORD=true для сброса)."
      }`,
    );
    return;
  }

  const referralCode = `OWNER-${randomBytes(4).toString("hex").toUpperCase()}`;

  await prisma.user.create({
    data: {
      email,
      passwordHash,
      name,
      globalRole: "OWNER",
      referralCode,
      consentAcceptedAt: new Date(),
    },
  });

  console.log(`OWNER создан: ${email} (referral code: ${referralCode})`);
}

async function main(): Promise<void> {
  await seedOwner();
}

main()
  .catch((error: unknown) => {
    console.error("Ошибка seed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
