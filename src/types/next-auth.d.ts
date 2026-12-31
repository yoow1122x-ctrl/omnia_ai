import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      suspended?: boolean;
      deleted?: boolean;
    } & DefaultSession["user"];
  }
}
