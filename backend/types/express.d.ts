// What this app adds to Express's requests and responses, so TypeScript
// knows about them everywhere
declare global {
  namespace Express {
    interface Request {
      // Set by the auth middleware (middlewares/auth.ts): the signed-in
      // user's Google account id
      userId?: string;
      // Also set by it: when this login's token was signed, in seconds
      // since 1970 (the session check tells the page how old it is)
      loginIat?: number;
    }
    interface Locals {
      // A route that catches an error saves it here, so the request's log
      // line can say why it failed (middlewares/requestLog.ts)
      error?: unknown;
    }
  }
}

export {};
