import assert from "node:assert/strict";
import test from "node:test";
import { parseArgs, parsePullRequest, planSync, run, syncRepository } from "./pr-sync.mjs";

const BASE = "a".repeat(40);
const HEAD = "b".repeat(40);
const OTHER = "c".repeat(40);
const OLD = "2026-12-01T00:00:00Z";
const FRESH = "2026-12-05T11:59:00Z";
const EXACT = "2026-12-05T11:45:00Z";
const NOW = Date.parse("2026-12-05T12:00:00Z");
const QUIET = 900000;

function marker(baseSha) {
  return `<!-- pr-sync:conflict base=${baseSha} -->`;
}

function record(overrides = {}) {
  return {
    number: 7,
    baseRef: "main",
    baseSha: BASE,
    headRef: "feature",
    headSha: HEAD,
    headCommittedAt: OLD,
    mergeable: true,
    authorLogin: "ada",
    authorBot: false,
    headRepo: "acme/app",
    baseRepo: "acme/app",
    behindBy: 0,
    ...overrides,
  };
}

function githubPull(overrides = {}) {
  const headRepo = Object.hasOwn(overrides, "headRepo") ? overrides.headRepo : "acme/app";
  return {
    number: overrides.number ?? 7,
    title: "Title that must stay out of the comment",
    body: "Body that must stay out of the comment",
    mergeable: Object.hasOwn(overrides, "mergeable") ? overrides.mergeable : true,
    mergeable_state: overrides.mergeable_state ?? "dirty",
    user: overrides.user ?? { login: "ada", type: "User" },
    base: {
      ref: overrides.baseRef ?? "main",
      sha: overrides.baseSha ?? BASE,
      repo: { full_name: "acme/app" },
    },
    head: {
      ref: overrides.headRef ?? "feature",
      sha: overrides.headSha ?? HEAD,
      repo: headRepo == null ? null : { full_name: headRepo },
    },
  };
}

function fakeGitHub(pulls, options = {}) {
  const byNumber = new Map(pulls.map((pull) => [pull.number, pull]));
  const writes = [];
  return {
    writes,
    async request(method, url, body) {
      if (method === "GET" && url.includes("/pulls?")) {
        return {
          status: 200,
          body: (options.list ?? pulls).map((pull) => ({
            number: pull.number,
            mergeable: null,
            head: { sha: "0".repeat(40) },
          })),
        };
      }
      const pullMatch = url.match(/\/pulls\/(\d+)$/);
      if (method === "GET" && pullMatch) {
        return { status: 200, body: byNumber.get(Number(pullMatch[1])) };
      }
      if (method === "GET" && url.includes("/commits/")) {
        const sha = decodeURIComponent(url.slice(url.lastIndexOf("/") + 1));
        const committedAt = options.committedAt?.[sha] ?? OLD;
        return {
          status: 200,
          body: {
            commit: {
              committer: { date: committedAt },
              author: { date: FRESH },
            },
          },
        };
      }
      if (method === "GET" && url.includes("/compare/")) {
        const sha = decodeURIComponent(url.slice(url.lastIndexOf("...") + 3));
        return { status: 200, body: { behind_by: options.behindBy?.[sha] ?? 0, ahead_by: 4 } };
      }
      if (method === "GET" && url.includes("/comments")) {
        const number = Number(url.match(/\/issues\/(\d+)\/comments/)[1]);
        return { status: 200, body: options.comments?.[number] ?? [] };
      }
      if (method !== "GET") {
        writes.push({ method, url, body });
        if (options.onWrite) return options.onWrite(method, url, body);
        return { status: method === "PUT" ? 202 : 201, body: {} };
      }
      throw new Error(`unexpected ${method} ${url}`);
    },
  };
}

function sync(pulls, options = {}) {
  const client = fakeGitHub(pulls, options);
  return syncRepository({
    client,
    owner: "acme",
    repo: "app",
    apply: options.apply ?? false,
    summon: options.summon ?? false,
    quietMs: options.quietMs ?? 0,
    now: options.now ?? NOW,
  }).then((report) => ({ client, report }));
}

test("parsePullRequest reads the pull, the committer date, and behind_by", () => {
  const parsed = parsePullRequest(
    githubPull({
      number: 12,
      baseRef: "stack-base",
      headRef: "stack-head",
      user: { login: "dependabot[bot]", type: "Bot" },
      mergeable: null,
    }),
    { commit: { committer: { date: OLD }, author: { date: FRESH } } },
    { behind_by: 3, ahead_by: 9, status: "diverged" },
  );
  assert.deepEqual(parsed, {
    number: 12,
    baseRef: "stack-base",
    baseSha: BASE,
    headRef: "stack-head",
    headSha: HEAD,
    headCommittedAt: OLD,
    mergeable: null,
    authorLogin: "dependabot[bot]",
    authorBot: true,
    headRepo: "acme/app",
    baseRepo: "acme/app",
    behindBy: 3,
  });
});

test("parsePullRequest uses the author date when the committer date is absent", () => {
  const parsed = parsePullRequest(
    githubPull({ headRepo: null }),
    { commit: { author: { date: FRESH } } },
    { behind_by: 0 },
  );
  assert.equal(parsed.headCommittedAt, FRESH);
  assert.equal(parsed.headRepo, null);
});

test("a fork is skipped before a bot author", () => {
  assert.deepEqual(
    planSync(record({ headRepo: "ada/app", authorBot: true, behindBy: 4, mergeable: true }), [], {
      quietMs: 0,
      now: NOW,
    }),
    { type: "skip", reason: "fork" },
  );
});

test("a bot author is skipped, including dependabot", () => {
  assert.deepEqual(
    planSync(
      record({
        authorLogin: "dependabot[bot]",
        authorBot: true,
        behindBy: 4,
        mergeable: false,
      }),
      [],
      { quietMs: 0, now: NOW },
    ),
    { type: "skip", reason: "bot-author" },
  );
});

test("unknown mergeability waits even when the pull request is behind", () => {
  assert.deepEqual(
    planSync(record({ mergeable: null, behindBy: 6, headCommittedAt: OLD }), [], { quietMs: 0, now: NOW }),
    { type: "wait", reason: "unknown-mergeability" },
  );
});

test("unknown mergeability waits when nothing is behind", () => {
  assert.deepEqual(planSync(record({ mergeable: null, behindBy: 0 }), [], { quietMs: 0, now: NOW }), {
    type: "wait",
    reason: "unknown-mergeability",
  });
});

test("a pull request that is not behind is current", () => {
  assert.deepEqual(planSync(record({ behindBy: 0, mergeable: false }), [], { quietMs: QUIET, now: NOW }), {
    type: "current",
  });
});

test("a head commit newer than quietMs waits", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: true, headCommittedAt: FRESH }), [], { quietMs: QUIET, now: NOW }),
    { type: "wait", reason: "head-too-fresh" },
  );
});

test("a fresh conflict waits instead of summoning", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: false, headCommittedAt: FRESH }), [], { quietMs: QUIET, now: NOW }),
    { type: "wait", reason: "head-too-fresh" },
  );
});

test("quietMs 0 updates a commit made at now", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: true, headCommittedAt: new Date(NOW).toISOString() }), [], {
      quietMs: 0,
      now: NOW,
    }),
    { type: "update", expectedHeadSha: HEAD },
  );
});

test("a commit as old as quietMs is ready to update", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: true, headCommittedAt: EXACT }), [], { quietMs: QUIET, now: NOW }),
    { type: "update", expectedHeadSha: HEAD },
  );
});

test("a clean pull request that is behind asks to update its head", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: true, baseRef: "stack-base" }), [], { quietMs: QUIET, now: NOW }),
    { type: "update", expectedHeadSha: HEAD },
  );
});

test("a conflict with this base sha waits", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: false }), [{ body: `note\n${marker(BASE)}\n` }], {
      quietMs: 0,
      now: NOW,
    }),
    { type: "conflict-waiting" },
  );
});

test("a marker for another base sha still summons", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: false, baseRef: "stack-base" }), [{ body: marker(OTHER) }], {
      quietMs: 0,
      now: NOW,
    }),
    { type: "summon", baseSha: BASE },
  );
});

test("a conflict without a marker summons", () => {
  assert.deepEqual(
    planSync(record({ behindBy: 2, mergeable: false, baseRef: "stack-base" }), [{ body: marker(`${BASE} `) }], {
      quietMs: 0,
      now: NOW,
    }),
    { type: "summon", baseSha: BASE },
  );
});

test("apply updates a behind pull request from the detail payload", async () => {
  const { client, report } = await sync([githubPull({ number: 42, baseRef: "stack-base" })], {
    apply: true,
    behindBy: { [HEAD]: 3 },
  });
  assert.deepEqual(report.results[0].plan, { type: "update", expectedHeadSha: HEAD });
  assert.deepEqual(report.results[0].result, { type: "updated" });
  assert.deepEqual(client.writes, [
    {
      method: "PUT",
      url: "https://api.github.com/repos/acme/app/pulls/42/update-branch",
      body: { expected_head_sha: HEAD },
    },
  ]);
});

test("a dry run prints the plan and writes nothing", async () => {
  const lines = [];
  const writes = [];
  const code = await run(["--repo", "acme/app", "--quiet-ms", "0"], {
    env: { GH_TOKEN: "github_pat_from_env", GITHUB_TOKEN: "github_pat_other" },
    now: NOW,
    stdout: (text) => lines.push(text),
    stderr: (text) => lines.push(text),
    request: async (method, url, body) => {
      if (method !== "GET") writes.push({ method, url, body });
      if (url.includes("/pulls?")) {
        return { status: 200, body: [{ number: 7, mergeable: false, head: { sha: OTHER } }] };
      }
      if (url.endsWith("/pulls/7")) return { status: 200, body: githubPull({ behindBy: 2, mergeable: true }) };
      if (url.includes("/commits/")) {
        return { status: 200, body: { commit: { committer: { date: OLD } } } };
      }
      if (url.includes("/compare/")) return { status: 200, body: { behind_by: 2 } };
      if (url.includes("/comments")) return { status: 200, body: [] };
      throw new Error(`unexpected ${method} ${url}`);
    },
  });
  assert.equal(code, 0);
  assert.deepEqual(writes, []);
  assert.deepEqual(JSON.parse(lines.join("\n")), [
    { number: 7, plan: { type: "update", expectedHeadSha: HEAD } },
  ]);
  assert.equal(lines.join("\n").includes("github_pat_from_env"), false);
  assert.equal(lines.join("\n").includes("github_pat_other"), false);
});

test("current, waiting, skipped, and already summoned pull requests write nothing", async () => {
  const pulls = [
    githubPull({ number: 1, headSha: "1".repeat(40), mergeable: false }),
    githubPull({ number: 2, headSha: "2".repeat(40), mergeable: null }),
    githubPull({ number: 3, headSha: "3".repeat(40), headRepo: "ada/app", mergeable: true }),
    githubPull({
      number: 4,
      headSha: "4".repeat(40),
      mergeable: true,
      user: { login: "dependabot[bot]", type: "Bot" },
    }),
    githubPull({ number: 5, headSha: "5".repeat(40), mergeable: false }),
  ];
  const { client, report } = await sync(pulls, {
    apply: true,
    summon: true,
    behindBy: {
      ["1".repeat(40)]: 0,
      ["2".repeat(40)]: 4,
      ["3".repeat(40)]: 4,
      ["4".repeat(40)]: 4,
      ["5".repeat(40)]: 4,
    },
    comments: { 5: [{ body: marker(BASE) }] },
  });
  assert.deepEqual(
    report.results.map((item) => item.result),
    [
      { type: "current" },
      { type: "wait", reason: "unknown-mergeability" },
      { type: "skip", reason: "fork" },
      { type: "skip", reason: "bot-author" },
      { type: "conflict-waiting" },
    ],
  );
  assert.deepEqual(client.writes, []);
});

test("a head that is too fresh writes nothing", async () => {
  const { client, report } = await sync([githubPull()], {
    apply: true,
    summon: true,
    quietMs: QUIET,
    behindBy: { [HEAD]: 2 },
    committedAt: { [HEAD]: FRESH },
  });
  assert.deepEqual(report.results[0].result, { type: "wait", reason: "head-too-fresh" });
  assert.deepEqual(client.writes, []);
});

test("summon posts one comment and a second plan with that marker writes nothing", async () => {
  const comments = [];
  const pull = githubPull({ number: 8, baseRef: "stack-base", mergeable: false });
  const client = fakeGitHub([pull], {
    behindBy: { [HEAD]: 2 },
    comments: { 8: comments },
    onWrite(method, url, body) {
      assert.equal(method, "POST");
      comments.push({ body: body.body });
      return { status: 201, body: {} };
    },
  });
  const first = await syncRepository({
    client,
    owner: "acme",
    repo: "app",
    apply: true,
    summon: true,
    quietMs: 0,
    now: NOW,
  });
  const expected = [
    "@cursor Merge origin/stack-base into feature. Do not force-push. Do not merge the pull request. Do not open a new pull request. Keep both sides. Run the checks for the files you change.",
    marker(BASE),
  ].join("\n");
  assert.deepEqual(first.results[0].result, { type: "summon", baseSha: BASE });
  assert.deepEqual(client.writes, [
    {
      method: "POST",
      url: "https://api.github.com/repos/acme/app/issues/8/comments",
      body: { body: expected },
    },
  ]);
  assert.equal(client.writes[0].body.body.includes("Body that must stay out of the comment"), false);
  assert.equal(client.writes[0].body.body.startsWith("@cursor"), true);
  assert.equal(client.writes[0].body.body.endsWith(marker(BASE)), true);
  const second = await syncRepository({
    client,
    owner: "acme",
    repo: "app",
    apply: true,
    summon: true,
    quietMs: 0,
    now: NOW,
  });
  assert.deepEqual(second.results[0].plan, { type: "conflict-waiting" });
  assert.deepEqual(client.writes, [
    {
      method: "POST",
      url: "https://api.github.com/repos/acme/app/issues/8/comments",
      body: { body: expected },
    },
  ]);
});

test("summon without the flag writes nothing", async () => {
  const { client, report } = await sync([githubPull({ mergeable: false })], {
    apply: true,
    summon: false,
    behindBy: { [HEAD]: 2 },
  });
  assert.deepEqual(report.results[0].result, { type: "summon", baseSha: BASE });
  assert.deepEqual(client.writes, []);
});

test("a 422 with no new commits is current and writes no comment", async () => {
  const { client, report } = await sync([githubPull()], {
    apply: true,
    summon: true,
    behindBy: { [HEAD]: 2 },
    onWrite() {
      return {
        status: 422,
        body: {
          message: "Validation Failed",
          errors: [{ message: "There are no new commits on the base branch." }],
        },
      };
    },
  });
  assert.deepEqual(report.results[0].result, { type: "current" });
  assert.deepEqual(client.writes.map((write) => write.method), ["PUT"]);
});

test("a 422 whose expected head sha did not match waits", async () => {
  const { client, report } = await sync([githubPull({ number: 9 })], {
    apply: true,
    summon: true,
    behindBy: { [HEAD]: 2 },
    onWrite() {
      return {
        status: 422,
        body: {
          message: "Validation Failed",
          errors: [{ message: "The expected head sha did not match the current head sha." }],
        },
      };
    },
  });
  assert.deepEqual(report.results[0].result, { type: "wait", reason: "head-sha-mismatch" });
  assert.deepEqual(client.writes, [
    {
      method: "PUT",
      url: "https://api.github.com/repos/acme/app/pulls/9/update-branch",
      body: { expected_head_sha: HEAD },
    },
  ]);
});

test("a 422 with a curled apostrophe in the head sha mismatch also waits", async () => {
  const { client, report } = await sync([githubPull()], {
    apply: true,
    summon: true,
    behindBy: { [HEAD]: 2 },
    onWrite() {
      return {
        status: 422,
        body: { message: "Expected head sha didn\u2019t match the current head sha." },
      };
    },
  });
  assert.deepEqual(report.results[0].result, { type: "wait", reason: "head-sha-mismatch" });
  assert.equal(client.writes.length, 1);
});

test("a 422 merge conflict summons when no marker exists", async () => {
  const { client, report } = await sync([githubPull({ number: 11, baseRef: "stack-base" })], {
    apply: true,
    summon: true,
    behindBy: { [HEAD]: 2 },
    onWrite(method) {
      if (method === "PUT") return { status: 422, body: { message: "merge conflict between base and head" } };
      return { status: 201, body: {} };
    },
  });
  assert.deepEqual(report.results[0].result, { type: "summon", baseSha: BASE });
  assert.deepEqual(
    client.writes.map((write) => write.url),
    [
      "https://api.github.com/repos/acme/app/pulls/11/update-branch",
      "https://api.github.com/repos/acme/app/issues/11/comments",
    ],
  );
  assert.equal(client.writes[1].body.body.endsWith(marker(BASE)), true);
  assert.equal(client.writes[1].body.body.includes("origin/stack-base"), true);
});

test("a 422 merge conflict with the marker does not comment again", async () => {
  const { client, report } = await sync([githubPull()], {
    apply: true,
    summon: true,
    behindBy: { [HEAD]: 2 },
    comments: { 7: [{ body: marker(BASE) }] },
    onWrite() {
      return { status: 422, body: { message: "merge conflict between base and head" } };
    },
  });
  assert.deepEqual(report.results[0].result, { type: "conflict-waiting" });
  assert.deepEqual(client.writes.map((write) => write.method), ["PUT"]);
});

test("a 422 merge conflict does not comment when summon is off", async () => {
  const { client, report } = await sync([githubPull()], {
    apply: true,
    summon: false,
    behindBy: { [HEAD]: 2 },
    onWrite() {
      return { status: 422, body: { message: "merge conflict between base and head" } };
    },
  });
  assert.deepEqual(report.results[0].result, { type: "summon", baseSha: BASE });
  assert.deepEqual(client.writes.map((write) => write.method), ["PUT"]);
});

test("an unrecognized 422 fails and does not comment", async () => {
  const lines = [];
  const writes = [];
  const code = await run(["--repo", "acme/app", "--apply", "--summon"], {
    env: { GH_TOKEN: "github_pat_from_env" },
    now: NOW,
    stdout: (text) => lines.push(text),
    stderr: (text) => lines.push(text),
    request: async (method, url, body) => {
      if (method !== "GET") {
        writes.push({ method, url, body });
        return { status: 422, body: { message: "cannot lock github_pat_from_env" } };
      }
      if (url.includes("/pulls?")) return { status: 200, body: [{ number: 7 }] };
      if (url.endsWith("/pulls/7")) return { status: 200, body: githubPull() };
      if (url.includes("/commits/")) return { status: 200, body: { commit: { committer: { date: OLD } } } };
      if (url.includes("/compare/")) return { status: 200, body: { behind_by: 2 } };
      if (url.includes("/comments")) return { status: 200, body: [] };
      throw new Error(`unexpected ${method} ${url}`);
    },
  });
  assert.equal(code, 1);
  assert.deepEqual(writes.map((write) => write.method), ["PUT"]);
  assert.equal(lines.join("\n").includes("github_pat_from_env"), false);
  assert.match(lines.join("\n"), /unrecognized 422|cannot lock/);
});

test("a full page of open pull requests fails before any write", async () => {
  const writes = [];
  const listed = Array.from({ length: 100 }, (_, index) => ({ number: index + 1 }));
  const code = await run(["--apply", "--summon"], {
    env: { GITHUB_TOKEN: "github_pat_from_env", GITHUB_REPOSITORY: "acme/app" },
    stdout: () => {},
    stderr: (text) => writes.push(text),
    request: async (method, url) => {
      if (method !== "GET") throw new Error(`wrote ${method} ${url}`);
      if (url.includes("/pulls?")) return { status: 200, body: listed };
      throw new Error(`fetched ${url}`);
    },
  });
  assert.equal(code, 1);
  assert.match(writes.join("\n"), /open pull request page is full at 100/);
});

test("missing token, missing repo, and unknown flags fail", async () => {
  assert.equal(await run(["--repo", "acme/app"], { env: {}, stdout: () => {}, stderr: () => {} }), 1);
  const repoLines = [];
  assert.equal(await run([], { env: { GH_TOKEN: "x" }, stdout: () => {}, stderr: (text) => repoLines.push(text) }), 1);
  assert.match(repoLines.join("\n"), /--repo or GITHUB_REPOSITORY is required/);
  const flagLines = [];
  assert.equal(
    await run(["--repo", "acme/app", "--force"], {
      env: { GH_TOKEN: "x" },
      stdout: () => {},
      stderr: (text) => flagLines.push(text),
    }),
    1,
  );
  assert.match(flagLines.join("\n"), /unknown argument: --force/);
  assert.throws(() => parseArgs(["--quiet-ms", "-1"], { GITHUB_REPOSITORY: "acme/app" }), /non-negative integer/);
});

test("GH_TOKEN is sent to api.github.com and GITHUB_TOKEN is the fallback", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    seen.push({ url, authorization: init.headers.Authorization, body: init.body });
    return { status: 200, async text() { return "[]"; } };
  };
  const preferred = await run(["--repo", "acme/app"], {
    env: { GH_TOKEN: "github_pat_preferred", GITHUB_TOKEN: "github_pat_fallback" },
    fetch: fetchImpl,
    stdout: () => {},
    stderr: () => {},
  });
  const fallback = await run(["--repo", "acme/app"], {
    env: { GITHUB_TOKEN: "github_pat_fallback" },
    fetch: fetchImpl,
    stdout: () => {},
    stderr: () => {},
  });
  assert.equal(preferred, 0);
  assert.equal(fallback, 0);
  assert.deepEqual(
    seen.map((item) => item.authorization),
    ["Bearer github_pat_preferred", "Bearer github_pat_fallback"],
  );
  assert.equal(seen[0].url, "https://api.github.com/repos/acme/app/pulls?state=open&per_page=100");
  assert.equal(seen[0].url.includes("github_pat_preferred"), false);
  assert.equal(seen[0].url.includes("github_pat_fallback"), false);
  assert.equal(seen[0].body, undefined);
});

test("a failed read exits 1 and leaves the token out of the log", async () => {
  const lines = [];
  const code = await run(["--repo", "acme/app", "--apply"], {
    env: { GH_TOKEN: "github_pat_from_env" },
    stdout: (text) => lines.push(text),
    stderr: (text) => lines.push(text),
    request: async () => ({ status: 500, body: { message: "boom github_pat_from_env" } }),
  });
  assert.equal(code, 1);
  assert.equal(lines.join("\n").includes("github_pat_from_env"), false);
  assert.match(lines.join("\n"), /status 500/);
});
