import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { transformFileSync } from "@swc/core";
import axiosLib from "axios";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";

const locationOrigin = "https://codefest.example.test";
const invitation = "/ca-register?referralCode=INVITE01&source=shared";
const authPath = (path, params = {}) =>
  path + "?" + new URLSearchParams({ returnTo: invitation, ...params });
const emptyComponent = () => null;

function page(path, url, overrides = {}) {
  let index = 0;
  let effects = [];
  const hooks = [];
  const navigation = [];
  let current = new URL(url, locationOrigin);
  const location = {
    get href() { return current.href; },
    set href(path) { current = new URL(path, current); },
    get origin() { return current.origin; },
    get pathname() { return current.pathname; },
    get search() { return current.search; },
    get hash() { return current.hash; },
    get searchParams() { return current.searchParams; },
    replace(path) { this.href = path; },
  };
  const storage = new Map(overrides.storage);
  const api = overrides.api;
  const react = {
    ...React,
    useState(initial) {
      const state = (hooks[index++] ??= {
        value: typeof initial === "function" ? initial() : initial,
      });
      return [state.value, (value) => {
        state.value = typeof value === "function" ? value(state.value) : value;
      }];
    },
    useEffect(effect, deps) {
      const at = index++;
      const prev = hooks[at];
      if (prev && deps.every((dep, i) => Object.is(dep, prev.deps[i]))) return;
      effects.push(() => {
        prev?.cleanup?.();
        hooks[at] = { deps, cleanup: effect() };
      });
    },
  };
  const toast = { success() {}, error() {} };
  const window = { location };
  const localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const useLocation = () => location;

  function load(file, exposeModule = false) {
    const source = fileURLToPath(new URL("../src/" + file, import.meta.url));
    const compiled = transformFileSync(source, {
      jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true } },
      module: { type: "commonjs" },
    }).code.replaceAll("import.meta.env.VITE_BACKEND_URL", '"https://api.example.test"');
    const exports = {};
    function require(specifier) {
      const mocks = {
        react,
        "react-router-dom": {
          useLocation,
          useSearchParams: () => [location.searchParams],
          useNavigate: () => (destination) => navigation.push(destination),
          Link: ({ to, children }) => React.createElement("a", { href: to }, children),
        },
        axios: axiosLib,
        "react-hot-toast": toast,
        "react-csv": { CSVLink: ({ children }) => children },
        "react-copy-to-clipboard": {
          CopyToClipboard: ({ text, children }) =>
            React.createElement("span", { "data-copies": text }, children),
        },
      };
      if (specifier in mocks) return mocks[specifier];
      if (specifier.endsWith("axiosInstance") && api) return api;
      if (specifier.endsWith("context/context")) {
        return { useUser: () => overrides.user ?? { user: null, isAuthenticated: false } };
      }
      if (specifier.endsWith(".svg")) return "fixture.svg";
      if (specifier.endsWith(".css")) return {};
      if (specifier.includes("components/") || specifier.includes("backgrounds/") ||
        specifier === "react-pin-input") return emptyComponent;
      const dependency = new URL(specifier, "file://" + source);
      if (!dependency.pathname.endsWith(".js")) dependency.pathname += ".js";
      if (existsSync(dependency)) {
        return load(dependency.pathname.split("/src/").at(-1), true);
      }
      throw new Error("Unknown import " + specifier);
    }
    new Function("require", "exports", "window", "localStorage", "React", compiled)(
      require, exports, window, localStorage, react
    );
    return exposeModule ? exports : exports.default;
  }

  const Component = load(path);
  function render(props) {
    effects = [];
    index = 0;
    const element = Component(props);
    effects.forEach((effect) => effect());
    return element;
  }
  return { render, location, navigation, storage, instance: Component };
}

function find(element, predicate) {
  if (!React.isValidElement(element)) return;
  if (predicate(element)) return element;
  for (const child of React.Children.toArray(element.props.children)) {
    const match = find(child, predicate);
    if (match) return match;
  }
}

function button(tree, text) {
  return find(tree, (element) => element.type === "button" && element.props.children === text);
}

const event = { preventDefault() {} };

test("a signed-out CA invitation goes to login with its complete local destination", () => {
  const route = page("components/ProtectedRoute.jsx", invitation, { user: { user: {} } });
  route.render({ children: "Private CA form" });
  assert.equal(route.location.pathname + route.location.search, authPath("/login"));
});

test("password login, auth tabs, and ordinary login lead to the intended destination", async () => {
  const credentials = [];
  const options = {
    api: { async post(path, data) {
      credentials.push([path, JSON.parse(data)]);
      return { status: 200, data: { token: "token", refreshToken: "refresh" } };
    } },
  };
  for (const [url, expected] of [[authPath("/login"), invitation], ["/login", "/"]]) {
    const login = page("routes/Login.jsx", url, options);
    const tree = login.render();
    if (url.includes("?")) {
      button(tree, "Sign up").props.onClick();
      assert.deepEqual(login.navigation, [authPath("/signup")]);
    }
    await button(tree, "LOG IN").props.onClick();
    assert.equal(login.location.pathname + login.location.search, expected);
    assert.equal(login.storage.get("token"), "token");
  }
  assert.deepEqual(credentials[0], ["/auth/login", { email: "", password: "" }]);
});

test("email signup and OTP preserve the CA destination without account attribution", async () => {
  const requests = [];
  const api = { async post(path, data) {
    requests.push([path, JSON.parse(data)]);
    return { status: path === "/auth/signup" ? 200 : 201, data: { token: "new", refreshToken: "refresh" } };
  } };
  const signup = page("routes/Signup.jsx", authPath("/signup"), { api });
  button(signup.render(), "Login").props.onClick();
  assert.equal(signup.navigation[0], authPath("/login"));
  for (const [name, value] of Object.entries({
    username: "New User", email: "user+test@example.test", password: "password",
    confirmPassword: "password",
  })) {
    find(signup.render(), (el) => el.type === "input" && el.props.name === name)
      .props.onChange({ target: { name, value } });
  }
  await button(signup.render(), "SIGN UP").props.onClick(event);
  const [emailStep] = signup.navigation.slice(1);
  const search = new URL(emailStep, locationOrigin).searchParams;
  assert.equal(search.get("email"), "user+test@example.test");
  assert.equal(search.get("returnTo"), invitation);
  assert.equal(requests[0][1].referralCode ?? null, null);
  const verify = page("routes/VerifyEmail.jsx", emailStep, { api });
  find(verify.render(), (el) => el.props.length === 6).props.onComplete("123456");
  await find(verify.render(), (el) => el.props.text === "Verify >").props.onClick(event);
  assert.deepEqual(requests[1], ["/auth/verify_email", { email: "user+test@example.test", otp: "123456" }]);
  assert.equal(verify.location.pathname + verify.location.search, invitation);
});

test("both Google callback routes restore the CA invite while signup referral stays distinct", async () => {
  const signup = page("routes/Signup.jsx", authPath("/signup"));
  const startGoogle = find(signup.render(), (el) =>
    el.type === "button" && React.Children.toArray(el.props.children).includes("Sign in with Google"));
  startGoogle.props.onClick();
  assert.equal(signup.location.pathname, "/api/v1/Oauth2/google");
  assert.equal(signup.location.searchParams.get("returnTo"), invitation);
  assert.equal(signup.location.searchParams.get("referralCode"), null);

  const existing = page("routes/BackendRedirection.jsx", authPath("/backend_redirect", {
    token: "existing-token", refreshToken: "refresh-token",
  }));
  existing.render();
  assert.equal(existing.location.pathname + existing.location.search, invitation);
  assert.equal(existing.storage.get("token"), "existing-token");

  const newUser = page("routes/SetPassword.jsx", authPath("/setPassword", { email: "new@example.test" }), {
    api: { async post(path, data) {
      assert.equal(path, "/auth/set-password");
      assert.deepEqual(data, { email: "new@example.test", password: "password" });
      return { data: { token: "new-token", refreshToken: "refresh-token" } };
    } },
  });
  await find(newUser.render(), (el) => typeof el.props.onSubmit === "function").props.onSubmit("password");
  assert.equal(newUser.location.pathname + newUser.location.search, invitation);
  assert.equal(newUser.storage.get("token"), "new-token");

  const accountSignup = page("routes/Signup.jsx", "/signup?referralCode=ACCOUNT");
  find(accountSignup.render(), (el) =>
    el.type === "button" && React.Children.toArray(el.props.children).includes("Sign in with Google"))
    .props.onClick();
  assert.equal(accountSignup.location.searchParams.get("referralCode"), "ACCOUNT");
});

test("the callback does not follow external, ambiguous, or auth return paths", () => {
  for (const returnTo of ["//evil.example", "https://evil.example", "/\\evil.example", "/%2f/evil.example",
    "/.//evil.example", "/log%69n/", "/x/../signup", "/verifyEmail", "/backend_redirect",
    "/setPassword", "/login?again=1", "/\n/evil.example"]) {
    const url = "/backend_redirect?" + new URLSearchParams({ returnTo, token: "token", refreshToken: "refresh" });
    const callback = page("routes/BackendRedirection.jsx", url);
    callback.render();
    assert.equal(callback.location.href, locationOrigin + "/", returnTo);
  }
});

test("a first CA application sends the invite code or an optional blank", async () => {
  for (const removeInvite of [false, true]) {
    const requests = [];
    const api = {
      async get(path) { assert.equal(path, "/ca/my"); return { data: {} }; },
      async post(path, body) { requests.push([path, body]); return { data: { ...body, _id: "application" } }; },
    };
    const ca = page("components/ca_register.jsx", invitation, { api });
    ca.render();
    await setImmediate();
    const field = find(ca.render(), (el) => el.props.id === "ca_brought_by");
    assert.equal(field.props.value, "INVITE01");
    assert.equal(field.props.required, false);
    if (removeInvite) field.props.onChange({ target: { value: "" } });
    await find(ca.render(), (el) => el.type === "form").props.onSubmit(event);
    assert.equal(requests[0][0], "/ca");
    assert.equal(requests[0][1].ca_brought_by, removeInvite ? "" : "INVITE01");
    assert.equal(find(ca.render(), (el) => el.props.id === "ca_brought_by"), undefined);
  }
});

test("later invite links hide the field and leave attribution out of application updates", async () => {
  for (const status of ["pending", "approved", "rejected"]) {
    for (const savedCode of [undefined, "SAVED"]) {
      const saved = { _id: "application", status, ca_brought_by: savedCode };
      const requests = [];
      const api = {
        async get() { return { data: saved }; },
        async patch(path, body) { requests.push([path, body]); return { data: saved }; },
      };
      const ca = page("components/ca_register.jsx", invitation, { api });
      ca.render();
      await setImmediate();
      const tree = ca.render();
      assert.equal(find(tree, (el) => el.props.id === "ca_brought_by"), undefined);
      await find(tree, (el) => el.type === "form").props.onSubmit(event);
      assert.equal(requests[0][0], "/ca/application");
      assert.equal(Object.hasOwn(requests[0][1], "ca_brought_by"), false);
      assert.equal(requests[0][1].status, status === "rejected" ? "pending" : undefined);
    }
  }
});

test("approved CA application displays separate copyable invitation, signup link and short code", async () => {
  const ca = page("components/ca_register.jsx", "/ca-register", {
    api: { async get() { return { data: { _id: "app", status: "approved", referralCode: "CODE" } }; } },
  });
  ca.render();
  await setImmediate();
  const markup = renderToStaticMarkup(ca.render());
  assert.match(markup, /CA application invite/);
  assert.match(markup, /Account signup referral/);
  for (const value of [locationOrigin + "/ca-register?referralCode=CODE", locationOrigin + "/signup?referralCode=CODE", "CODE"]) {
    assert.ok(markup.includes(`data-copies="${value}"`), value);
  }
});

test("the admin dashboard refreshes all scores after a verified referral correction", async () => {
  const application = { _id: "application", user: { name: "Applicant" }, institute: "IIT", status: "approved" };
  const referrer = { _id: "referrer", user: { name: "Referrer" }, institute: "IIT", status: "approved", points: 0 };
  const calls = [];
  const api = {
    async get(path) { calls.push(["GET", path]); return { data: [application, referrer] }; },
    async patch(path, body) {
      calls.push(["PATCH", path, body]);
      referrer.points = 50;
      return { data: application, status: 200 };
    },
  };
  const dashboard = page("routes/Admin/AllCaRequests.jsx", "/allCaRequests", {
    api, user: { user: { role: "admin" } },
  });
  dashboard.render();
  await setImmediate();
  find(dashboard.render(), (el) => el.type === "select").props.onChange({ target: { value: "all" } });
  const tree = dashboard.render();
  const card = find(tree, (el) => el.props.request?._id === "application");
  await card.props.onCorrectReferral("application", "INVITE01");
  assert.deepEqual(calls, [
    ["GET", "/ca/all"],
    ["PATCH", "/ca/application", { ca_brought_by: "INVITE01" }],
    ["GET", "/ca/all"],
  ]);
  assert.equal(find(dashboard.render(), (el) => el.props.request?._id === "referrer").props.request.points, 50);
});

test("leaderboard link is public and the leaderboard supports rates, ties, arrays and status", async () => {
  const benefits = page("components/Benefit_CA.jsx", "/ca", { user: { user: {} } });
  const link = find(benefits.render(), (el) => el.props.href === "/ca_leaderboard" || el.props.to === "/ca_leaderboard");
  assert.ok(link);
  assert.equal(find(link, (el) => el.type === "button"), undefined);
  const entries = [
    { name: "One", institute: "A", points: 100 }, { name: "Two", institute: "B", points: 100 },
    { name: "Three", institute: "C", points: 50 },
  ];
  for (const [result, expected] of [
    [{ entries, scoring: { caApplicationApproval: 50, accountSignup: 20, eventRegistration: 10 } }, /\+50.*\+20.*\+10/],
    [entries, null],
    [[], /No campus ambassadors/],
    [new Error("offline"), /Unable to load the CA leaderboard/],
  ]) {
    const requests = [];
    const board = page("routes/CALeaderboard.jsx", "/ca_leaderboard", { api: {
      async get(path, config) {
        requests.push([path, config]);
        if (result instanceof Error) throw result;
        return { data: result };
      },
    } });
    board.render();
    await setImmediate();
    assert.equal(requests[0][0], "/ca/leaderboard");
    assert.equal(requests[0][1].params.includeScoring, true);
    const markup = renderToStaticMarkup(board.render());
    if (expected) assert.match(markup, expected);
    else assert.doesNotMatch(markup, /\+50|\+30/);
    if (result?.entries === entries || result === entries) {
      assert.deepEqual(Array.from(markup.matchAll(/<td[^>]*>(1|3)<\/td>/g), (m) => m[1]), ["1", "1", "3"]);
    }
  }
});

test("expired access retries using the raw refresh header and reauthentication retains the invite", async () => {
  for (const scenario of ["valid", "invalid", "missing", "invalid on login"]) {
    const storage = [["token", "expired"]];
    if (scenario !== "missing") storage.push(["refreshToken", "refresh"]);
    const current = scenario === "invalid on login" ? authPath("/login") : invitation;
    const { instance, location } = page("utils/axiosInstance.js", current, { storage });
    const paths = [];
    function unauthorized(config, error) {
      throw new axiosLib.AxiosError(error, undefined, config, undefined, {
        status: 401, data: { error },
      });
    }
    instance.defaults.adapter = async (config) => {
      paths.push(config.url);
      if (config.url === "/auth/refresh-token") {
        assert.equal(config.headers.get("X-Refresh-Token"), "refresh");
        if (scenario.startsWith("invalid")) unauthorized(config, "Invalid Refresh Token");
        return { status: 200, data: { token: "renewed" } };
      }
      if (config.headers.get("Authorization") !== "Bearer renewed") unauthorized(config, "Invalid JWT Token");
      return { status: 200, data: {} };
    };
    const request = instance.get("/ca/my", { headers: { Authorization: "Bearer expired" } });
    if (scenario === "valid") {
      await request;
      assert.deepEqual(paths, ["/ca/my", "/auth/refresh-token", "/ca/my"]);
      assert.equal(location.pathname + location.search, invitation);
    } else {
      await assert.rejects(request, /Invalid (JWT|Refresh) Token/);
      assert.equal(location.pathname + location.search, authPath("/login"));
    }
  }
});
