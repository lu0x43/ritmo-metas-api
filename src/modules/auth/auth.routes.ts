import { Hono } from "hono";
import { zValidator } from "@hono/zod-validator";
import { sign } from "hono/jwt";
import { and, eq, gt, isNull } from "drizzle-orm";
import { db } from "../../db";
import { passwordResetTokens, users } from "../../db/schema";
import { env } from "../../env";
import {
  forgotPasswordSchema,
  googleAuthSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  validateResetTokenQuerySchema,
} from "./auth.schemas";

export const authRoutes = new Hono();

async function generateAccessToken(userId: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  return sign(
    {
      sub: userId,
      iat: now,
      exp: now + 60 * 60 * 24 * 7, // 7 dias
    },
    env.JWT_SECRET,
    "HS256"
  );
}

authRoutes.post("/register", zValidator("json", registerSchema), async (c) => {
  const { name, email, password } = c.req.valid("json");

  const existingUser = await db.query.users.findFirst({
    where: eq(users.email, email),
  });

  if (existingUser) {
    return c.json(
      { message: "Este e-mail já está em uso. Tente outro ou faça login." },
      409
    );
  }

  const passwordHash = await Bun.password.hash(password);

  const [createdUser] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash,
    })
    .returning({
      id: users.id,
      name: users.name,
      email: users.email,
    });

  if (!createdUser) {
    return c.json({ message: "Erro ao criar conta." }, 500);
  }
  const token = await generateAccessToken(createdUser.id);

  return c.json(
    {
      token,
      user: createdUser,
    },
    201
  );
});

authRoutes.post("/login", zValidator("json", loginSchema), async (c) => {
  const { email, password } = c.req.valid("json");

  const user = await db.query.users.findFirst({
    where: eq(users.email, email),
  });

  if (!user || !user.passwordHash) {
    return c.json(
      { message: "E-mail ou senha incorretos. Confira e tente de novo." },
      401
    );
  }

  const isPasswordValid = await Bun.password.verify(
    password,
    user.passwordHash
  );

  if (!isPasswordValid) {
    return c.json(
      { message: "E-mail ou senha incorretos. Confira e tente de novo." },
      401
    );
  }

  const token = await generateAccessToken(user.id);

  return c.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
  });
});

authRoutes.post("/google", zValidator("json", googleAuthSchema), async (c) => {
  const { idToken } = c.req.valid("json");

  const googleRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(
      idToken
    )}`
  );

  if (!googleRes.ok) {
    return c.json({ message: "Token do Google inválido ou expirado." }, 401);
  }

  const googlePayload = (await googleRes.json()) as {
    sub?: string;
    email?: string;
    name?: string;
    email_verified?: string;
  };

  if (!googlePayload.sub || !googlePayload.email) {
    return c.json(
      { message: "Não foi possível obter os dados da conta Google." },
      401
    );
  }

  const normalizedEmail = googlePayload.email.trim().toLowerCase();
  const displayName =
    googlePayload.name?.trim() || normalizedEmail.split("@")[0] || "Usuário";

  let user = await db.query.users.findFirst({
    where: eq(users.email, normalizedEmail),
  });

  if (!user) {
    const [created] = await db
      .insert(users)
      .values({
        name: displayName,
        email: normalizedEmail,
        googleId: googlePayload.sub,
      })
      .returning();

    user = created;
  } else if (!user.googleId) {
    const [updated] = await db
      .update(users)
      .set({ googleId: googlePayload.sub })
      .where(eq(users.id, user.id))
      .returning();

    user = updated;
  }

  if (!user) {
    return c.json({ message: "Erro ao autenticar com o Google." }, 500);
  }

  const token = await generateAccessToken(user.id);

  return c.json({
    token,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
    },
  });
});

authRoutes.post(
  "/forgot-password",
  zValidator("json", forgotPasswordSchema),
  async (c) => {
    const { email } = c.req.valid("json");

    const user = await db.query.users.findFirst({
      where: eq(users.email, email),
    });

    if (user) {
      const token = `${crypto.randomUUID()}-${crypto.randomUUID()}`;
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000); // 1 hora

      await db.insert(passwordResetTokens).values({
        userId: user.id,
        token,
        expiresAt,
      });

      if (env.NODE_ENV === "development") {
        console.log(
          `\n🔑 [DEV] Link de recuperação para ${user.email}:\n${env.FRONTEND_URL}/reset-password?token=${token}\n`
        );
      }
    }

    return c.body(null, 204);
  }
);

authRoutes.get(
  "/reset-password/validate",
  zValidator("query", validateResetTokenQuerySchema),
  async (c) => {
    const { token } = c.req.valid("query");

    const resetRecord = await db.query.passwordResetTokens.findFirst({
      where: and(
        eq(passwordResetTokens.token, token),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date())
      ),
    });

    if (!resetRecord) {
      return c.json({ message: "Esse link expirou ou já foi utilizado." }, 410);
    }

    const user = await db.query.users.findFirst({
      where: eq(users.id, resetRecord.userId),
      columns: { email: true },
    });

    if (!user) {
      return c.json({ message: "Conta não encontrada." }, 404);
    }

    return c.json({ email: user.email });
  }
);

authRoutes.post(
  "/reset-password",
  zValidator("json", resetPasswordSchema),
  async (c) => {
    const { token, password } = c.req.valid("json");

    const resetRecord = await db.query.passwordResetTokens.findFirst({
      where: and(
        eq(passwordResetTokens.token, token),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, new Date())
      ),
    });

    if (!resetRecord) {
      return c.json({ message: "Esse link expirou ou já foi utilizado." }, 410);
    }

    const passwordHash = await Bun.password.hash(password);

    await db.transaction(async (tx) => {
      await tx
        .update(users)
        .set({ passwordHash })
        .where(eq(users.id, resetRecord.userId));

      await tx
        .update(passwordResetTokens)
        .set({ usedAt: new Date() })
        .where(eq(passwordResetTokens.id, resetRecord.id));
    });

    return c.body(null, 204);
  }
);
