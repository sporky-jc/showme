import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useDispatch } from "react-redux";
import { isAxiosError } from "axios";
import { API } from "../api";
import { fetchUser } from "../actions/user";
import type { AppDispatch } from "../reducers/types";

// The tester sign-in (tasks/tester-login-plan.md): a person testing by hand
// on a preview or the staging site, where Google can't sign anyone in. Only
// builds for previews and branch deploys have this page (VITE_TESTER_LOGIN,
// see netlify.toml and NavbarComp); production's build leaves it out, and
// production's backend answers 404 to the test login anyway.
//
// The pass is the one GitHub keeps in QA Wolf (TEST_LOGIN_SECRET). It is sent
// once, in the body of a JSON POST, and never kept: not in storage, the
// address or a cookie. The call lives here, not in api/index.ts, so
// production's code never holds it.

type Tester = "tester-parent" | "tester-student";

const why = (error: unknown) => {
  const status = isAxiosError(error) ? error.response?.status : undefined;
  if (status === 401) return "That pass didn't work. It may have run out. Copy a new one from QA Wolf.";
  if (status === 409) return "This tester is still being removed. Check Start clean and try again.";
  if (status === 429) return "Too many sign-ins just now. Wait a minute and try again.";
  return "That didn't work. Try again.";
};

export default function TesterLogin() {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const [pass, setPass] = useState("");
  const [fresh, setFresh] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [badPass, setBadPass] = useState(false);

  useEffect(() => {
    const was = document.title;
    document.title = "Tester sign-in";
    return () => {
      document.title = was;
    };
  }, []);

  // A message is cleared first and set again a moment later, so the same
  // words twice are still read out twice
  const say = (words: string) => {
    setProblem(null);
    setTimeout(() => setProblem(words), 0);
  };

  const signIn = async (role: Tester) => {
    if (busy) return;
    if (pass.trim() === "") return say("Paste the tester pass first.");
    setBusy(true);
    setProblem(null);
    try {
      await API.post("/auth/test", { secret: pass.trim(), role, ...(fresh ? { fresh: true } : {}) });
      if ((await dispatch(fetchUser(true))) !== "done") {
        setBadPass(false);
        setBusy(false);
        return say(why(null));
      }
      setPass("");
      navigate(role === "tester-parent" ? "/MyKids" : "/");
    } catch (error) {
      setBadPass(isAxiosError(error) && error.response?.status === 401);
      setBusy(false);
      say(why(error));
    }
  };

  return (
    <div className="paper-tester">
      <section className="paper-tester__card" aria-labelledby="tester-title">
        <h1 id="tester-title">Tester sign-in</h1>
        <p className="paper-tester__warning">
          Only type the pass on the staging site, or on a preview of a change you made yourself.
        </p>
        <div className="paper-tester__field">
          <label htmlFor="tester-pass">Tester pass</label>
          <input
            id="tester-pass"
            type="password"
            autoComplete="one-time-code"
            spellCheck={false}
            value={pass}
            aria-invalid={badPass || undefined}
            aria-describedby={badPass && problem ? "tester-problem" : undefined}
            onChange={(event) => {
              setPass(event.target.value);
              setBadPass(false);
            }}
          />
        </div>
        <label className="paper-tester__clean">
          <input
            type="checkbox"
            checked={fresh}
            aria-describedby="tester-clean-help"
            onChange={(event) => setFresh(event.target.checked)}
          />
          Start clean
        </label>
        <p id="tester-clean-help" className="paper-tester__help">
          Removes this tester's own sentences and kids first.
        </p>
        {problem && (
          <p id="tester-problem" role="alert" className="paper-tester__problem">
            {problem}
          </p>
        )}
        <button
          type="button"
          className="paper-btn paper-btn--action"
          aria-disabled={busy || undefined}
          onClick={() => void signIn("tester-parent")}
        >
          Sign in as tester parent
        </button>
        <button
          type="button"
          className="paper-btn paper-tester__other"
          aria-disabled={busy || undefined}
          onClick={() => void signIn("tester-student")}
        >
          Sign in as tester student
        </button>
        <p className="paper-tester__help">
          Where's the pass? QA Wolf, staging, TEST_LOGIN_SECRET. Never paste it in chat or a pull request.
        </p>
      </section>
    </div>
  );
}
