import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { setImmediate } from "node:timers/promises";
import { transformFileSync } from "@swc/core";
import axiosLib from "axios";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import catalog from "../src/store/events.js";
import * as teamCardId from "../src/utils/teamCardId.js";

function compileComponent(path) {
  return transformFileSync(
    fileURLToPath(new URL(`../src/${path}.jsx`, import.meta.url)),
    {
      jsc: { target: "es2022", parser: { syntax: "ecmascript", jsx: true } },
      module: { type: "commonjs" },
    }
  ).code;
}

const compiledEvent = compileComponent("routes/Event");
const compiledMyTeams = compileComponent("routes/MyTeams");
const compiledJoinTeam = compileComponent("components/JoinTeamModal");
const compiledAxios = transformFileSync(
  fileURLToPath(new URL("../src/utils/axiosInstance.js", import.meta.url)),
  { module: { type: "commonjs" } }
).code.replace("import.meta.env.VITE_BACKEND_URL", '"http://localhost"');

function axiosWithToastRecorder(t, adapter) {
  const messages = [];
  const exports = {};
  t.mock.method(console, "error", () => {});
  new Function("require", "exports", compiledAxios)(
    (source) =>
      source === "axios"
        ? axiosLib
        : { error: (message) => messages.push(message) },
    exports
  );
  exports.default.defaults.adapter = adapter;
  return { axios: exports.default, messages };
}

function rejectResponse(config, status, message) {
  throw new axiosLib.AxiosError(message, undefined, config, undefined, {
    status,
    data: { success: false, error: message },
  });
}

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function findElement(element, predicate) {
  if (!React.isValidElement(element)) return;
  if (predicate(element)) return element;
  for (const child of React.Children.toArray(element.props.children)) {
    const match = findElement(child, predicate);
    if (match) return match;
  }
}

const testEvent = (eventId = "7", overrides = {}) => ({
  eventId,
  registrations_open: true,
  maxMembers: 2,
  eventDeadline: "2100-01-01T00:00:00.000Z",
  ...overrides,
});

// Use the real JSX and React's HTML renderer with a deterministic effect lifecycle.
function setupComponent(t, code, imports, token, { document, props } = {}) {
  let hookIndex = 0;
  let effectsToRun = [];
  const hooks = [];
  const react = {
    ...React,
    useState(initial) {
      const index = hookIndex++;
      const state = (hooks[index] ??= {
        value: typeof initial === "function" ? initial() : initial,
      });
      return [
        state.value,
        (value) => {
          state.value =
            typeof value === "function" ? value(state.value) : value;
        },
      ];
    },
    useRef(initial) {
      return (hooks[hookIndex++] ??= { current: initial });
    },
    useEffect(effect, deps) {
      const index = hookIndex++;
      const previous = hooks[index];
      if (previous && deps.every((dep, i) => Object.is(dep, previous.deps[i])))
        return;
      effectsToRun.push(() => {
        previous?.cleanup?.();
        hooks[index] = { deps, cleanup: effect() };
      });
    },
  };
  react.useLayoutEffect = react.useEffect;
  const exports = {};
  const load = new Function(
    "require",
    "exports",
    "localStorage",
    "navigator",
    "document",
    code
  );
  load(
    (source) => {
      if (source === "react") return react;
      return (
        imports[source] ??
        (source.endsWith(".png") ? "fixture.png" : () => null)
      );
    },
    exports,
    { getItem: token },
    { userAgent: "chrome" },
    document
  );
  function unmount() {
    hooks.splice(0).forEach((hook) => hook.cleanup?.());
  }
  t.after(unmount);

  return {
    render(inspect) {
      hookIndex = 0;
      effectsToRun = [];
      const element = exports.default(props);
      inspect?.(element);
      const html = renderToStaticMarkup(element);
      effectsToRun.forEach((effect) => effect());
      return html;
    },
    unmount,
  };
}

function eventPage(t, get, auth = { isAuthenticated: false, user: {} }) {
  let name = "Arithmetica";
  const imports = {
    "react-router-dom": {
      useParams: () => ({ name }),
      Link: ({ to, children }) =>
        React.createElement("a", { href: to }, children),
    },
    "../context/context.jsx": { useUser: () => auth },
    "../components/TeamRegistrationModel.jsx": () =>
      React.createElement("dialog", { open: true }, "Team registration modal"),
    "../utils/axiosInstance.js": { get },
    "../store/events.js": catalog,
    "../utils/teamCardId.js": teamCardId,
  };

  return {
    navigate(nextName) {
      name = nextName;
    },
    authenticate(nextAuth) {
      auth = nextAuth;
    },
    ...setupComponent(t, compiledEvent, imports, () =>
      auth.isAuthenticated ? "local-token" : null
    ),
  };
}

const member = { isAuthenticated: true, user: { _id: "test-account" } };
const noSignup = /Register Now!|Join Team/;

test("missing Vista shows one inline error and no generic toast", async (t) => {
  const paths = [];
  const { axios, messages } = axiosWithToastRecorder(t, async (config) => {
    paths.push(config.url);
    rejectResponse(config, 404, "Event Not Found");
  });
  const page = eventPage(t, axios.get, member);
  page.navigate("Vista");
  page.render();
  await setImmediate();
  assert.deepEqual(paths.sort(), ["/event/3", "/event/is_member/3"]);
  assert.equal((page.render().match(/Event unavailable/g) ?? []).length, 1);
  assert.deepEqual(messages, []);
});

test("a failed signup request still rejects and shows its default toast", async (t) => {
  const { axios, messages } = axiosWithToastRecorder(t, async (config) => {
    rejectResponse(config, 400, "Registration Closed");
  });
  await assert.rejects(axios.post("/team/create", {}), /Registration Closed/);
  assert.deepEqual(messages, ["Registration Closed"]);
});

test("Arithmetica treats a legacy null event response as unavailable", async (t) => {
  const page = eventPage(t, async (path) => {
    assert.equal(path, "/event/7");
    return { data: null };
  });
  page.render();
  await setImmediate();
  assert.match(page.render(), /Event unavailable/i);
  assert.doesNotMatch(page.render(), noSignup);
});

test("a missing or mismatched backend event cannot offer signup", async (t) => {
  for (const response of [
    () => {
      throw Object.assign(new Error("Missing event"), {
        response: { status: 404 },
      });
    },
    () => ({ data: testEvent("6") }),
  ]) {
    const page = eventPage(t, async () => response());
    page.render();
    await setImmediate();
    assert.match(page.render(), /Event unavailable/i);
    assert.doesNotMatch(page.render(), noSignup);
  }
});

test("an event network failure offers a retry and no signup", async (t) => {
  const page = eventPage(t, async () => {
    throw new Error("Offline");
  });
  page.render();
  await setImmediate();
  assert.match(page.render(), /Unable to load event registration/i);
  assert.match(page.render(), /Retry/i);
  assert.doesNotMatch(page.render(), noSignup);
});

test("a registered user can reach My Team after registration closes", async (t) => {
  const page = eventPage(
    t,
    async (path) => ({
      data:
        path === "/event/is_member/7"
          ? { isMember: true, teamName: "Team #1" }
          : testEvent("7", { registrations_open: false }),
    }),
    member
  );
  page.render();
  await setImmediate();
  const html = page.render();
  assert.match(html, /href="\/myTeams#[^"]*Team%20%231"[^>]*>My Team<\/a>/);
  assert.doesNotMatch(html, noSignup);
});

test("signup waits for membership and stays hidden after a membership failure", async (t) => {
  const membership = deferred();
  const page = eventPage(
    t,
    async (path) =>
      path === "/event/is_member/7"
        ? membership.promise
        : { data: testEvent() },
    member
  );
  page.render();
  await setImmediate();
  assert.match(page.render(), /Checking team membership/i);
  assert.doesNotMatch(page.render(), noSignup);
  membership.reject(new Error("Offline"));
  await setImmediate();
  assert.match(page.render(), /Unable to check team membership/i);
  assert.doesNotMatch(page.render(), noSignup);
});

test("an open backend deadline lets a fresh account register despite the old catalog date", async (t) => {
  const page = eventPage(
    t,
    async (path) => ({
      data: path === "/event/is_member/7" ? { isMember: false } : testEvent(),
    }),
    member
  );
  page.render();
  await setImmediate();
  const html = page.render();
  assert.match(html, /Register Now!/);
  assert.match(html, /Join Team/);
  assert.doesNotMatch(html, /Registration Closed/i);
});

test("route and authentication changes discard stale registration and membership responses", async (t) => {
  const oldEvent = deferred();
  const oldMembership = deferred();
  const signedInMembership = deferred();
  const requests = [];
  const page = eventPage(
    t,
    async (path) => {
      requests.push(path);
      if (path === "/event/7") return oldEvent.promise;
      if (path === "/event/is_member/7") return oldMembership.promise;
      if (path === "/event/is_member/6") return signedInMembership.promise;
      assert.equal(path, "/event/6");
      return { data: testEvent("6") };
    },
    member
  );
  page.render();
  page.navigate("Codewars");
  page.authenticate({ isAuthenticated: false, user: {} });
  assert.doesNotMatch(page.render(), noSignup);
  await setImmediate();
  assert.match(page.render(), /Register Now!/);
  page.authenticate({
    isAuthenticated: true,
    user: { _id: "another-account" },
  });
  assert.doesNotMatch(page.render(), noSignup);
  oldEvent.resolve({ data: testEvent("7", { registrations_open: false }) });
  oldMembership.resolve({ data: { isMember: true, teamName: "Old team" } });
  signedInMembership.resolve({ data: { isMember: false } });
  await setImmediate();
  const html = page.render();
  assert.match(html, /Register Now!/);
  assert.doesNotMatch(html, /Old team|>My Team</);
  assert.deepEqual(requests.sort(), [
    "/event/6",
    "/event/6",
    "/event/7",
    "/event/is_member/6",
    "/event/is_member/7",
  ]);
});

test("a past backend deadline keeps signup closed even when the flag is on", async (t) => {
  const page = eventPage(
    t,
    async (path) => ({
      data:
        path === "/event/is_member/7"
          ? { isMember: false }
          : testEvent("7", {
              eventDeadline: "2000-01-01T00:00:00.000Z",
            }),
    }),
    member
  );
  page.render();
  await setImmediate();
  assert.match(page.render(), /Registration Closed/);
  assert.doesNotMatch(page.render(), noSignup);
});

test("My Teams focuses the event-specific team after the teams request completes", async (t) => {
  const pending = deferred();
  const teamName = "Team #1";
  const id = teamCardId.getTeamCardId("7", teamName);
  const calls = [];
  const imports = {
    "react-router-dom": { useLocation: () => ({ hash: `#${id}` }) },
    "../context/context": { useUser: () => member },
    "../utils/axiosInstance": {
      get(path) {
        assert.equal(path, "/team/myTeams");
        return pending.promise;
      },
    },
    "../components/TeamCard": ({ team }) =>
      React.createElement("div", {
        id: teamCardId.getTeamCardId(team.event.eventId, team.teamName),
      }),
    "../utils/teamCardId.js": teamCardId,
  };
  const document = {
    getElementById(target) {
      assert.equal(target, id);
      return {
        focus: (options) => calls.push(["focus", options]),
        scrollIntoView: (options) => calls.push(["scroll", options]),
      };
    },
  };
  const { render } = setupComponent(
    t,
    compiledMyTeams,
    imports,
    () => "local-token",
    { document }
  );

  render();
  assert.deepEqual(calls, []);
  pending.resolve({
    data: ["6", "7"].map((eventId) => ({
      teamName,
      teamCode: eventId,
      event: { eventId },
    })),
  });
  await setImmediate();
  const html = render();
  assert.ok(html.includes(`id="${id}"`));
  assert.deepEqual(calls, [
    ["focus", { preventScroll: true }],
    ["scroll", { block: "start" }],
  ]);
});

test("returning to an event after navigation does not reopen its previous signup modal", async (t) => {
  const page = eventPage(
    t,
    async (path) => ({
      data: path.startsWith("/event/is_member/")
        ? { isMember: false }
        : testEvent(path.split("/").at(-1)),
    }),
    member
  );
  page.render();
  await setImmediate();
  page.render((tree) => {
    const register = findElement(
      tree,
      (element) =>
        element.type === "button" && element.props.children === "Register Now!"
    );
    register.props.onClick();
  });
  assert.match(page.render(), /Team registration modal/);
  page.navigate("Codewars");
  page.render();
  await setImmediate();
  assert.doesNotMatch(page.render(), /Team registration modal/);
  page.navigate("Arithmetica");
  page.render();
  await setImmediate();
  const html = page.render();
  assert.match(html, /Register Now!/);
  assert.doesNotMatch(html, /Team registration modal/);
});

test("a team join that finishes after the modal unmounts cannot redirect", async (t) => {
  const pending = deferred();
  const destinations = [];
  const imports = {
    "react-router-dom": {
      useNavigate: () => (destination) => destinations.push(destination),
    },
    "../utils/axiosInstance": {
      post(path) {
        assert.equal(path, "/member/join");
        return pending.promise;
      },
    },
  };
  const modal = setupComponent(
    t,
    compiledJoinTeam,
    imports,
    () => "local-token",
    {
      props: { isOpen: true, onClose() {} },
    }
  );

  let join;
  modal.render((tree) => {
    join = findElement(
      tree,
      (element) =>
        element.type === "button" && element.props.children === "Join"
    );
  });
  const finished = join.props.onClick();
  modal.unmount();
  pending.resolve({ data: { success: true } });
  await finished;
  assert.deepEqual(destinations, []);
});
