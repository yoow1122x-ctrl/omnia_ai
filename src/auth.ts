import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import { getAccountStatus } from "@/lib/account-data";
import { clearAccountTombstone, pruneAccountTombstones } from "@/lib/account-tombstones";
import { database } from "@/lib/database";

const { handlers, auth: resolveAuth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  basePath: "/api/auth",
  providers: [
    Google({
      clientId: process.env.AUTH_GOOGLE_ID,
      clientSecret: process.env.AUTH_GOOGLE_SECRET,
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    async jwt({ token, account, profile }) {
      if (account?.provider === "google") {
        token.googleSub = profile?.sub ?? token.sub;
        if (token.googleSub) clearAccountTombstone(database, String(token.googleSub));
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.googleSub ?? token.sub ?? "");
      }
      return session;
    },
  },
  pages: { signIn: "/login", error: "/login" },
});

export { handlers, signIn, signOut };

export async function auth() {
  pruneAccountTombstones(database);
  const session = await resolveAuth();
  const userId = session?.user?.id;
  if (userId) {
    const status = getAccountStatus(userId);
    if (status === "suspended") return { ...session, user: { ...session.user, suspended: true } };
    if (status === "deleted") return { ...session, user: { ...session.user, deleted: true } };
  }
  return session;
}
