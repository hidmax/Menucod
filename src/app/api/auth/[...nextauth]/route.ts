import { handlers } from "@/auth";

// Auth.js использует Prisma и bcrypt; route handler по умолчанию работает в Node.js.
export const { GET, POST } = handlers;
