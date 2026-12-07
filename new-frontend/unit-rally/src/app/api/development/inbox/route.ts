import { getApprovedDevelopmentApplication } from "@/server/development/approved-binding";
import { developmentInbox } from "@/server/development/inbox-http";
export async function POST(request: Request) {
  const app = getApprovedDevelopmentApplication();
  return developmentInbox(
    request,
    app
      ? {
          origin: app.onboarding.origin,
          expiresAt: app.expiresAt,
          readSession: app.auth.api.getSession,
          take: app.inbox.take,
        }
      : null,
  );
}
