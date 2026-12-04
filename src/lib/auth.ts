


// export const authOptions = {
//   providers: [
//     CredentialsProvider({
//       name: "Credentials",
//       credentials: {
//         email: { type: "email" },
//         password: { type: "password" },
//       },

//       async authorize(credentials) {
//         if (!credentials?.email || !credentials?.password) return null

//         const business = await getBusiness()

//         if (!business) return null

//         const user = await getUserPrisma(credentials.email, business.id)
//         if (!user) return null

//         const valid = await bcrypt.compare(credentials.password, user.password)
//         if (!valid) return null

//         return {
//           id: user.id,
//           email: user.email,
//           name: user.name,
//           businessId: business.id,
//           role: user.role,
//         }
//       },
//     }),
//   ],

//   session: {
//     strategy: "jwt",
//   },

//   callbacks: {
//     async jwt({ token, user }) {
//       if (user) {
//         token.userId = user.id
//         token.businessId = user.businessId
//         token.role = user.role
//       }
//       return token
//     },

//     async session({ session, token }) {
//       if (session.user) {
//         session.user.id = token.userId
//         session.user.businessId = token.businessId
//         session.user.role = token.role
//       }
//       return session
//     },
//   },
// }


// import NextAuth from "next-auth"

// declare module "next-auth" {
//   interface Session {
//     user: {
//       id: string
//       businessId: string
//       role: string
//       name?: string | null
//       email?: string | null
//     }
//   }

//   interface User {
//     businessId: string
//     role: string
//   }
// }

// declare module "next-auth/jwt" {
//   interface JWT {
//     userId: string
//     businessId: string
//     role: string
//   }
// }

// import type { NextAuthOptions } from "next-auth"
// import CredentialsProvider from "next-auth/providers/credentials"
// import bcrypt from "bcrypt"

// import { getUserPrisma } from "@/lib/prisma"
// // import { NextAuthOptions } from "next-auth"
// import { getBusiness } from "@/lib/getBusiness"

// export const authOptions: NextAuthOptions = {
//   providers: [
//     CredentialsProvider({
//       name: "Credentials",
//       credentials: {
//         username: { type: "text" },
//         password: { type: "password" },
//       },

//       async authorize(credentials) {
//         if (!credentials?.username || !credentials?.password) return null

//         const business = await getBusiness()
//         if (!business) return null

//         const user = await getUserPrisma(credentials.username.toLowerCase(), business.id)
//         if (!user) return null

//         const valid = await bcrypt.compare(credentials.password, user.password)
//         if (!valid) return null

//         return {
//           id: user.id,
//           email: user.email,
//           name: user.name,
//           username: user.username,
//           businessId: business.id,
//           role: user.role,
//         }
//       },
//     }),
//   ],

//   session: {
//     strategy: "jwt",
//   },

//   callbacks: {
//     async jwt({ token, user }) {
//       if (user) {
//         token.userId = user.id
//         token.businessId = user.businessId
//         token.username = user.username
//         token.role = user.role
//       }
//       return token
//     },

//     async session({ session, token }) {
//       if (session.user) {
//         session.user.id = token.userId
//         session.user.businessId = token.businessId
//         session.user.username = token.username
//         session.user.role = token.role
//       }
//       return session
//     },
//   },
// }

// src/lib/auth.ts
import { betterAuth } from "better-auth";
import { createAuthMiddleware, APIError } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import prisma from "@/lib/prisma2"
import { hashPassword, verifyPassword } from "@/lib/hashPassword"
import { getBusiness } from "@/lib/getBusiness"

/**
 * Lee una lista de origenes separados por comas y la deja lista para comparar.
 *
 * Better Auth compara el Origin como cadena exacta, asi que una barra final o
 * un espacio de mas -lo mas facil de colar al pegar una URL en el panel de
 * Vercel- rechazan el login con "Invalid origin" sin decir por que. Aqui se
 * quitan la barra final, los espacios y unas comillas si vinieran pegadas.
 */
function normalizarOrigenes(valor?: string): string[] {
  if (!valor) return [];
  return valor
    .split(",")
    .map((o) => o.trim().replace(/^["']|["']$/g, "").replace(/\/+$/, ""))
    .filter(Boolean);
}

// Cada despliegue de preview en Vercel vive en una URL DISTINTA, que nadie
// puede anotar por adelantado en TRUSTED_ORIGINS: cambia en cada push. Por eso
// la lista tambien se arma sola con las variables que Vercel inyecta
// -requieren "Enable access to System Environment Variables", que ya esta
// activado en el proyecto-:
//
//   VERCEL_BRANCH_URL  glam-os-git-<rama>-<equipo>.vercel.app  (vive con la rama)
//   VERCEL_URL         glam-os-<hash>-<equipo>.vercel.app      (unica por despliegue)
//
// Fuera de Vercel las tres estan vacias y esto no agrega nada.
const origenesDeVercel: string[] = [
  process.env.VERCEL_BRANCH_URL,
  process.env.VERCEL_URL,
  process.env.VERCEL_PROJECT_PRODUCTION_URL,
]
  .filter((h): h is string => !!h)
  .map((h) => `https://${h.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`);

// En un preview la app se abre por su propia URL. Si baseURL sigue apuntando a
// produccion, Better Auth arma sus rutas contra un dominio que no es el que el
// navegador tiene enfrente. En produccion no se toca nada.
const urlBase =
  process.env.VERCEL_ENV === "preview" && origenesDeVercel[0]
    ? origenesDeVercel[0]
    : process.env.BETTER_AUTH_URL;

const STATIC_TRUSTED_ORIGINS: string[] = [
  "https://brillartebloom.vercel.app",
  "https://evorasalon.vercel.app",
  "https://demo-glamos.vercel.app",
  ...normalizarOrigenes(process.env.BETTER_AUTH_URL),
  ...normalizarOrigenes(process.env.TRUSTED_ORIGINS),
  ...origenesDeVercel,
];

/**
 * Resuelve orígenes confiables de forma dinámica para que dar de alta un salón
 * nuevo (ej. https://valbuca.vercel.app o https://valbuca.glamos.app) funcione
 * al instante sin editar TRUSTED_ORIGINS ni redesplegar.
 *
 * Seguridad CSRF: solo se autoriza un origen dinámico cuando:
 *  1) coincide exactamente con el Host que recibió la petición (mismo origen), y
 *  2) su subdominio (slug) corresponde a un Business activo en PostgreSQL.
 */
async function resolveDynamicTrustedOrigins(request?: Request): Promise<string[]> {
  if (!request) return STATIC_TRUSTED_ORIGINS;

  const originHeader = request.headers.get("origin");
  if (!originHeader) return STATIC_TRUSTED_ORIGINS;

  const cleanOrigin = originHeader.trim().replace(/\/+$/, "");
  if (STATIC_TRUSTED_ORIGINS.includes(cleanOrigin)) {
    return STATIC_TRUSTED_ORIGINS;
  }

  try {
    const parsed = new URL(cleanOrigin);
    const isHttps = parsed.protocol === "https:";
    const isDevHttp = process.env.NODE_ENV !== "production" && parsed.protocol === "http:";
    if (!isHttps && !isDevHttp) return STATIC_TRUSTED_ORIGINS;

    const reqHost = (
      request.headers.get("x-forwarded-host") ||
      request.headers.get("host") ||
      ""
    )
      .split(",")[0]
      .trim()
      .toLowerCase();

    // Debe ser una petición del mismo host (previene CSRF desde terceros)
    if (!reqHost || parsed.host.toLowerCase() !== reqHost) {
      return STATIC_TRUSTED_ORIGINS;
    }

    const hostname = parsed.hostname.toLowerCase();
    const slug = hostname.split(".")[0];
    if (!slug || slug === "www" || slug === "localhost") {
      return STATIC_TRUSTED_ORIGINS;
    }

    const exists = await prisma.business.findUnique({
      where: { slug, active: true },
      select: { id: true },
    });

    if (exists) {
      return [...STATIC_TRUSTED_ORIGINS, cleanOrigin];
    }
  } catch {
    // URL inválida: cae a la lista estática
  }

  return STATIC_TRUSTED_ORIGINS;
}

export const auth = betterAuth({
  database: prismaAdapter(prisma, {
    provider: "postgresql",
  }),
  baseURL: urlBase,
  emailAndPassword: {
    enabled: true,
    // Las cuentas solo las crea el administrador del salón desde /employees.
    // Mantener el sign-up abierto permitía registrar usuarios arbitrarios vía POST /api/auth/sign-up/email.
    disableSignUp: true,
    password: {
      hash: async (password) => hashPassword(password),
      verify: async ({ password, hash }) => verifyPassword(password, hash),
    }
  },
  // Autoriza automáticamente cualquier subdominio cuyo slug exista como salón activo en BD
  // (además de la lista base y TRUSTED_ORIGINS), sin requerir redeploy al dar de alta salones.
  trustedOrigins: resolveDynamicTrustedOrigins,
  user: {
    additionalFields: {
      lastName: {
        type: "string",
        required: true,
      },
      phone: {
        type: "string",
        required: false,
      },
      // Ya no hay businessId ni role en User: la pertenencia a un salon y el
      // rol dentro de el viven en Employee (la membresia).
    }
  },
  session: {
    additionalFields: {
      // La sesion queda atada al salon en el que se inicio. Tenerlos aqui
      // evita consultar la membresia en cada request del middleware.
      businessId: { type: "string", required: false, input: false },
      role: { type: "string", required: false, input: false },
    }
  },
  secret: process.env.BETTER_AUTH_SECRET,
  // No usamos nextCookies(): sign-in/sign-out pasan por /api/auth/[...all],
  // y en better-auth 1.5 + Next.js 16 el hook de nextCookies escribe una cookie
  // de sonda en cada getSession(), disparando x-action-revalidated en cada Server Action.
  plugins: [],
  hooks: {
    // Solo puede entrar quien tenga una membresia activa en el salon del
    // subdominio. El correo ya es unico global, asi que la identidad no es
    // ambigua; lo que se valida aqui es la pertenencia.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;

      const email = ctx.body?.email;
      if (!email) return;

      const business = await getBusiness();
      if (!business) {
        throw new APIError("UNAUTHORIZED", {
          message: "No se pudo identificar el negocio de esta direccion.",
        });
      }

      const membership = await prisma.employee.findFirst({
        where: {
          active: true,
          businessId: business.id,
          user: { email, active: true },
        },
        select: { id: true },
      });

      if (!membership) {
        // Mensaje generico: no revelamos si el correo existe en otro salon.
        throw new APIError("UNAUTHORIZED", {
          message: "Correo o contrasena incorrectos.",
        });
      }
    })
  },
  databaseHooks: {
    session: {
      create: {
        // Se sella la sesion con el salon y el rol vigentes al iniciarla.
        before: async (session) => {
          const business = await getBusiness();
          if (!business) return;

          const membership = await prisma.employee.findFirst({
            where: { userId: session.userId, businessId: business.id, active: true },
            select: { role: true },
          });
          if (!membership) return;

          return {
            data: {
              ...session,
              businessId: business.id,
              role: membership.role,
            },
          };
        },
      },
    },
  },
});
