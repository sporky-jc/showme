import express from "express";
import cookieParser from "cookie-parser";
import routerUrls from "./routes/routes.js";
import requestLog from "./middlewares/requestLog.js";

// Build the Express app without starting it or connecting to a database,
// so tests can import it and supply their own throwaway database.
const app = express();

// First, so every request gets a log line, including ones answered early
// (static files, the size check below).
app.use(requestLog);

app.use(express.static("public"));

// Browsers keep no copy of any answer from here on (errors too), so a kid's
// sentences or name can't be read back out of a shared computer's cache.
// Kept here, not in middlewares/ (tasks/claude-no-store-plan.md).
app.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

// A sentence is a few hundred bytes; 1mb leaves plenty of room while stopping
// anyone from tying up the server with huge requests.
const MAX_BODY_BYTES = 1024 * 1024;

// On Cloud Functions, Firebase reads the body before this app runs, so the
// limits on express.json()/urlencoded() below never get a chance to apply.
// Every normal request declares its size in Content-Length, so check that first.
app.use((req, res, next) => {
  if (Number(req.headers["content-length"]) > MAX_BODY_BYTES) {
    return res.status(413).json({ message: "Request too large" });
  }
  next();
});

// Turn the request's text body into req.body. Express has this built in.
// (Outside Cloud Functions, e.g. in tests, these limits apply as well.)
app.use(express.json({ limit: MAX_BODY_BYTES }));
app.use(express.urlencoded({ limit: MAX_BODY_BYTES, extended: true }));
// No cors(): the site calls this API on its own address (Netlify forwards
// /api here), local dev goes through Vite's proxy, and the worker isn't a
// browser. So no other site's page is told it may read the answers.
// Turns the browser's "Cookie: a=1; b=2" header into req.cookies = { a, b }
app.use(cookieParser());

// '/' will the be the start of all routes
app.use("/", routerUrls);

export default app;
