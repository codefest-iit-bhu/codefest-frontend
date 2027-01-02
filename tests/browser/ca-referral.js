async (page, { distDir, cases = [] }) => {
  const origin = "https://codefest-test.example";
  const invite = "/ca-register?referralCode=INVITE01";
  const oldApp = {
    _id: "application",
    institute: "Test Institute",
    ca_brought_by: "SAVED001",
    referralCode: "MYCODE01",
    status: "approved",
  };
  const results = [];
  let calls = [];
  let application;
  let allowRefresh;
  let otpEmail;
  let board;
  let browserContext;
  let tab;

  const check = (condition, message) => {
    if (!condition) throw new Error(message);
  };
  const url = (path) => origin + path;
  const referredBy = () => tab.getByLabel("Referred By (optional)");
  const arrive = (path) => tab.waitForURL(url(path), { timeout: 3000 });
  const expectReferral = async (value) => {
    await tab.waitForFunction(
      (expected) => document.querySelector("#ca_brought_by")?.value === expected,
      value,
      { timeout: 3000 }
    );
  };

  let caseNumber = 0;

  async function run(name, flow) {
    caseNumber++;
    if (cases.length && !cases.includes(caseNumber)) return;
    calls = [];
    application = {};
    allowRefresh = true;
    otpEmail = undefined;
    board = "scoring";
    browserContext = await page.context().browser().newContext();
    tab = await browserContext.newPage();
    tab.setDefaultTimeout(3000);
    try {
      await browserContext.route("**/*", async (route) => {
        const request = route.request();
        const requestUrl = new URL(request.url());
        const { pathname, searchParams } = requestUrl;
        if (requestUrl.origin !== origin) return route.abort();
        if (!pathname.startsWith("/api/v1/")) {
          if (request.isNavigationRequest()) {
            return route.fulfill({ path: distDir + "/index.html" });
          }
          return route.fulfill({ path: distDir + pathname })
            .catch(() => route.abort());
        }
        const path = pathname.slice("/api/v1".length);
        const body = request.postDataJSON();
        const headers = request.headers();
        calls.push({ path, body, headers, query: Object.fromEntries(searchParams) });
        const json = (data, status = 200) => route.fulfill({ status, json: data });
        const redirect = (path, params) => route.fulfill({
          status: 302,
          headers: { location: url(path) + "?" + params.toString() },
        });
        const session = { token: "access", refreshToken: "refresh" };

        if (path === "/user/me") {
          return headers.authorization === "Bearer access"
            ? json({ _id: "user", name: "Tester" })
            : json({ error: "Invalid JWT Token" }, 401);
        }
        if (path === "/auth/refresh-token") {
          return allowRefresh && headers["x-refresh-token"] === "refresh"
            ? json(session)
            : json({ error: "Invalid Refresh Token" }, 401);
        }
        if (path === "/auth/login") return json(session);
        if (path === "/auth/signup") {
          otpEmail = body.email;
          return json({ success: true });
        }
        if (path === "/auth/verify_email") {
          return body.email === otpEmail && body.otp === "123456"
            ? json(session, 201)
            : json({ error: "OTP Invalid or Expired" }, 400);
        }
        if (path === "/auth/set-password") return json(session, 201);
        if (path === "/Oauth2/google") {
          const params = new URLSearchParams();
          if (searchParams.has("returnTo")) params.set("returnTo", searchParams.get("returnTo"));
          if (otpEmail) {
            params.set("email", otpEmail);
            return redirect("/setPassword", params);
          }
          Object.entries(session).forEach(([key, value]) => params.set(key, value));
          return redirect("/backend_redirect", params);
        }
        if (path === "/ca/my") return json(application);
        if (path === "/ca") {
          application = { ...body, _id: "new", status: "pending" };
          return json(application, 201);
        }
        if (path === "/ca/leaderboard") {
          if (board === "error") return json({ error: "Test outage" }, 500);
          if (board === "empty") return json([]);
          const entries = [
            { name: "First", institute: "IIT", points: 50 },
            { name: "Tied", institute: "IIT", points: 50 },
            { name: "Third", institute: "IIT", points: 20 },
          ];
          return json(board === "legacy" ? entries : {
            entries,
            scoring: { caApplicationApproval: 50, accountSignup: 20, eventRegistration: 10 },
          });
        }
        return json({});
      });
      await flow();
      results.push({ name, passed: true });
    } catch (error) {
      results.push({ name, url: tab.url(), error: error.message.split("\n").slice(0, 5).join("\n") });
    } finally {
      await browserContext.close();
    }
  }

  function seedSession(token = "access") {
    return tab.addInitScript(({ token }) => {
      if (!sessionStorage.getItem("seeded")) {
        localStorage.setItem("token", token);
        localStorage.setItem("refreshToken", "refresh");
        sessionStorage.setItem("seeded", "yes");
      }
    }, { token });
  }

  async function login() {
    await tab.getByPlaceholder("email", { exact: true }).fill("person@example.test");
    await tab.getByPlaceholder("password", { exact: true }).fill("test-password");
    await tab.getByRole("button", { name: "LOG IN", exact: true }).click();
  }

  await run("Signed-in recipient sees the invite and can submit with Referred By blank", async () => {
    await seedSession();
    await tab.goto(url(invite));
    await expectReferral("INVITE01");
    check(!(await referredBy().getAttribute("required")), "Referred By must be optional");
    await referredBy().clear();
    for (const [label, value] of [
      ["Institute Name", "Test Institute"],
      ["Graduation Year", "2028"],
      ["Contact Number", "1234567890"],
      ["WhatsApp Number", "1234567890"],
      ["Branch", "Engineering"],
    ]) await tab.getByLabel(label).fill(value);
    await tab.getByRole("button", { name: "Submit Request" }).click();
    await tab.getByRole("button", { name: "Update Request" }).waitFor();
    check(await referredBy().count() === 0, "Referred By must disappear after submission");
    const submission = calls.find(({ path }) => path === "/ca");
    check(submission && !submission.body.ca_brought_by, "Expected a blank submitted CA referral");
  });

  await run("Saved referral survives another invite and approved CA sees both links and code", async () => {
    application = oldApp;
    await seedSession();
    await tab.goto(url(invite));
    await tab.getByRole("button", { name: "Update Request" }).waitFor();
    check(await referredBy().count() === 0, "An existing application must hide Referred By");
    for (const destination of [
      url("/ca-register?referralCode=MYCODE01"),
      url("/signup?referralCode=MYCODE01"),
      "MYCODE01",
    ]) await tab.getByText(destination, { exact: true }).waitFor();
    await browserContext.grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    for (const [label, link] of [
      ["Copy CA application invite", url("/ca-register?referralCode=MYCODE01")],
      ["Copy Account signup referral", url("/signup?referralCode=MYCODE01")],
      ["Copy Referral code", "MYCODE01"],
    ]) {
      await tab.getByRole("button", { name: label, exact: true }).click();
      const clipboard = await tab.evaluate(() => navigator.clipboard.readText());
      check(clipboard === link, `${label} copied an unexpected value`);
    }
  });

  await run("Signed-out recipient keeps the invite through both tabs and password login", async () => {
    await tab.goto(url(invite));
    await tab.waitForURL(/\/login\?/);
    await tab.getByRole("button", { name: "Sign up", exact: true }).click();
    await tab.waitForURL(/\/signup\?/);
    await tab.getByRole("button", { name: "Login", exact: true }).click();
    await login();
    await arrive(invite);
    await expectReferral("INVITE01");
  });

  await run("Email signup and OTP return to the invite without signup attribution", async () => {
    await tab.goto(url(invite));
    await tab.getByRole("button", { name: "Sign up", exact: true }).click();
    await tab.getByPlaceholder("name", { exact: true }).fill("Test User");
    await tab.getByPlaceholder("email", { exact: true }).fill("otp+test@example.test");
    await tab.getByPlaceholder("password", { exact: true }).fill("test-password");
    await tab.getByPlaceholder("confirm password", { exact: true }).fill("test-password");
    await tab.getByRole("button", { name: "SIGN UP", exact: true }).last().click();
    await tab.waitForURL(/verifyEmail/i);
    check(!calls.find(({ path }) => path === "/auth/signup")?.body.referralCode, "Signup received the CA invite as account attribution");
    const digits = tab.locator(".pincode-input-text");
    for (const [index, digit] of Array.from("123456").entries()) await digits.nth(index).fill(digit);
    await tab.getByText("Verify >", { exact: true }).click();
    await arrive(invite);
    await expectReferral("INVITE01");
  });

  for (const needsPassword of [false, true]) {
    await run(`Google callback ${needsPassword ? "with password setup" : "for existing account"} returns to invite`, async () => {
      if (needsPassword) otpEmail = "google+test@example.test";
      await tab.goto(url(invite));
      await tab.getByRole("button", { name: "Log in with Google" }).click();
      if (needsPassword) {
        await tab.waitForURL(/setPassword/i);
        const passwords = tab.locator("input[type=password]");
        await passwords.first().fill("test-password");
        if (await passwords.count() > 1) await passwords.nth(1).fill("test-password");
        await tab.getByRole("button", { name: /create password/i }).click();
      }
      await arrive(invite);
      await expectReferral("INVITE01");
      const google = calls.find(({ path }) => path === "/Oauth2/google");
      check(google.query.returnTo === invite && !google.query.referralCode, "Google start received incorrect attribution");
    });
  }

  await run("Expired access retries with the raw refresh token", async () => {
    await seedSession("expired");
    await tab.goto(url(invite));
    await expectReferral("INVITE01");
    check(calls.some(({ path, headers }) => path === "/auth/refresh-token" && headers["x-refresh-token"] === "refresh"), "Raw refresh token missing");
  });

  await run("Rejected refresh keeps the invite through reauthentication", async () => {
    allowRefresh = false;
    await seedSession("expired");
    await tab.goto(url(invite));
    await tab.waitForURL(/\/login\?/);
    await login();
    await arrive(invite);
    await expectReferral("INVITE01");
  });

  await run("Ordinary auth and invalid return destinations go home", async () => {
    await tab.goto(url("/login?returnTo=%2F%2Fexample.org%2F"));
    await login();
    await arrive("/");
  });

  await run("Leaderboard opens publicly, uses backend rates, and keeps tied ranks", async () => {
    await tab.goto(url("/CA"));
    await tab.getByText("CA Leaderboard", { exact: true }).click();
    await arrive("/ca_leaderboard");
    await tab.getByRole("row", { name: /Tied/ }).waitFor();
    check(calls.some(({ path, query }) => path === "/ca/leaderboard" && query.includeScoring === "true"), "Frontend did not request scoring");
    const ranks = await tab.locator("tbody tr td:first-child").allTextContents();
    check(ranks.join() === "1,1,3", `Incorrect ranks ${ranks}`);
    check((await tab.locator("main").innerText()).includes("+50"), "Backend rates are missing");
  });

  await run("Leaderboard supports the older array and explicit empty and error states", async () => {
    board = "legacy";
    await tab.goto(url("/ca_leaderboard"));
    await tab.getByRole("row", { name: /Tied/ }).waitFor();
    board = "empty";
    await tab.reload();
    await tab.getByText(/No campus ambassadors/).waitFor();
    board = "error";
    await tab.reload();
    await tab.getByText(/Unable to load the CA leaderboard/).waitFor();
  });

  await run("Reauthentication on the login route keeps an existing invite", async () => {
    allowRefresh = false;
    await seedSession("expired");
    const destination = url("/login?") + new URLSearchParams({ returnTo: invite });
    await tab.goto(destination);
    await tab.waitForFunction(() => localStorage.getItem("token") === null);
    await login();
    await arrive(invite);
    await expectReferral("INVITE01");
  });

  return results;
}
