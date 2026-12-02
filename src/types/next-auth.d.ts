import type { GlobalRole } from "@prisma/client";
import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface User {
    role: GlobalRole;
    sessionVersion: number;
  }

  interface Session {
    user: {
      id: string;
      role: GlobalRole;
      sessionVersion: number;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    role?: GlobalRole;
    sessionVersion?: number;
  }
}
