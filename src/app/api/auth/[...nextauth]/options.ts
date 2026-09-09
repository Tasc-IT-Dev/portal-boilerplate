import { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from 'bcryptjs';
import { 
  validateAccountNotLockedPg,
  incrementFailedAttemptsPg,
  resetFailedAttemptsPg,
} from '@/lib/portalContactLockout';
import { prisma } from '@/lib/database/prisma';
import { getRequiredTenantId } from '@/lib/config/serverEnv';
import { validateObjectId } from '@/lib/querySecurity';
import { isPortalModuleEnabled, MODULE_PORTAL_KEY } from '@tasc-dev/portal-shared';

declare module "next-auth" {
  interface Session {
    user: {
      /** Postgres `customer_contacts.id` (stringified) */
      id: string;
      /** Legacy Mongo contact ObjectId when present on the row */
      mongoContactId?: string;
      firstName: string;
      lastName: string;
      email: string;
      position: string;
      customerId: string;
    }
  }

  interface User {
    id: string;
    mongoContactId?: string;
    firstName: string;
    lastName: string;
    email: string;
    position: string;
    customerId: string;
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    mongoContactId?: string;
    customerId?: string;
  }
}

export const authOptions: NextAuthOptions = {
  providers: [
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        console.log('Auth attempt for email:', credentials?.email);

        if (!credentials?.email || !credentials?.password) {
          console.log('Missing credentials');
          throw new Error('Please enter your email and password');
        }

        const emailTrim = credentials.email.trim();
        const ipAddress = 'unknown';

        try {
          const tenantId = getRequiredTenantId();

          const portalFeature = await prisma.tenant_features.findUnique({
            where: {
              tenant_id_feature_key: {
                tenant_id: BigInt(tenantId),
                feature_key: MODULE_PORTAL_KEY,
              },
            },
            select: { feature_key: true, enabled: true },
          });
          if (
            !isPortalModuleEnabled(
              portalFeature
                ? [{ feature_key: portalFeature.feature_key, enabled: portalFeature.enabled }]
                : []
            )
          ) {
            console.log('Portal module disabled for tenant', tenantId);
            throw new Error(
              'This customer portal is not currently available. Please contact your account representative.'
            );
          }

          const pgContact = await prisma.customer_contacts.findFirst({
            where: {
              tenant_id: BigInt(tenantId),
              email: { equals: emailTrim, mode: 'insensitive' },
              has_portal_access: true,
            },
            include: {
              customers: { select: { legacy_mongo_id: true } },
            },
          });

          if (!pgContact) {
            console.log('No Postgres portal contact for:', emailTrim);
            throw new Error('Invalid email or password');
          }

          await validateAccountNotLockedPg(tenantId, pgContact.id);

          const pwdHash = pgContact.password_hash?.trim();
          let isValid = false;
          if (pwdHash && pwdHash.startsWith('$2')) {
            isValid = await bcrypt.compare(credentials.password, pwdHash);
          }

          if (!isValid) {
            const lockoutResult = await incrementFailedAttemptsPg(
              tenantId,
              pgContact.id,
              ipAddress
            );
            if (lockoutResult.locked) {
              const minutes = Math.ceil(
                (lockoutResult.lockedUntil!.getTime() - Date.now()) / (60 * 1000)
              );
              throw new Error(
                `Account has been locked due to multiple failed login attempts. Please try again in ${minutes} minute(s).`
              );
            }
            console.log('Invalid password for contact:', emailTrim);
            throw new Error('Invalid email or password');
          }

          await resetFailedAttemptsPg(tenantId, pgContact.id);

          const legacyContactId = pgContact.legacy_mongo_id?.trim();
          const mongoIdForSession =
            legacyContactId && validateObjectId(legacyContactId)
              ? legacyContactId
              : undefined;

          const companyLegacy = pgContact.customers?.legacy_mongo_id?.trim();
          const companyIdStr = companyLegacy || String(pgContact.customer_id);

          console.log('Authentication successful for:', emailTrim);

          return {
            id: String(pgContact.id),
            mongoContactId: mongoIdForSession,
            firstName: pgContact.first_name,
            lastName: pgContact.last_name,
            email: pgContact.email ?? emailTrim,
            position: pgContact.position ?? '',
            customerId: companyIdStr,
          };
        } catch (error) {
          console.error('Authentication error:', error);
          throw error;
        }
      },
    }),
  ],
  pages: {
    signIn: '/login',
    error: '/auth/error',
  },
  session: {
    strategy: 'jwt',
    maxAge: 30 * 24 * 60 * 60,
  },
  callbacks: {
    async jwt({ token, user, trigger }) {
      if (user) {
        token.id = user.id;
        token.mongoContactId = user.mongoContactId;
        token.firstName = user.firstName;
        token.lastName = user.lastName;
        token.email = user.email;
        token.position = user.position;
        token.customerId = user.customerId;
      }

      if (trigger === 'update' && token.id) {
        try {
          const idStr = String(token.id);
          const isNumericPgContactId = /^\d+$/.test(idStr);

          if (isNumericPgContactId) {
            const tenantId = getRequiredTenantId();
            const pgRow = await prisma.customer_contacts.findFirst({
              where: {
                id: BigInt(idStr),
                tenant_id: BigInt(tenantId),
              },
              select: {
                email: true,
                first_name: true,
                last_name: true,
                position: true,
                customers: { select: { legacy_mongo_id: true } },
              },
            });
            if (pgRow) {
              if (pgRow.email != null) token.email = pgRow.email;
              token.firstName = pgRow.first_name;
              token.lastName = pgRow.last_name;
              token.position = pgRow.position;
              const legacyCompanyId = pgRow.customers.legacy_mongo_id;
              if (legacyCompanyId) {
                token.customerId = legacyCompanyId;
              }
            }
          }
        } catch (error) {
          console.error('Error updating JWT token:', error);
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.mongoContactId = token.mongoContactId as string | undefined;
        session.user.firstName = token.firstName as string;
        session.user.lastName = token.lastName as string;
        session.user.email = token.email as string;
        session.user.position = token.position as string;
        session.user.customerId = token.customerId as string;
      }
      return session;
    },
  },
  secret: (() => {
    const secret = process.env.NEXTAUTH_SECRET;
    if (!secret) {
      console.error('CRITICAL: NEXTAUTH_SECRET environment variable is not set');
      throw new Error('NEXTAUTH_SECRET environment variable must be set');
    }
    return secret;
  })(),
  debug: process.env.NODE_ENV === 'development',
};
