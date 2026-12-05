import { pathToFileURL } from "node:url";

const API = "https://api.github.com";

export function parsePullRequest(pull, commit, compare) {
  if (!pull || typeof pull !== "object") {
    throw new Error("pull request payload is not an object");
  }
  const number = pull.number;
  if (!Number.isInteger(number) || number < 1) {
    throw new Error("pull request number is missing");
  }
  const baseRef = pull.base?.ref;
  const baseSha = pull.base?.sha;
  const headRef = pull.head?.ref;
  const headSha = pull.head?.sha;
  if (typeof baseRef !== "string" || baseRef === "") {
    throw new Error(`pull request ${number} base ref is missing`);
  }
  if (typeof baseSha !== "string" || baseSha === "") {
    throw new Error(`pull request ${number} base sha is missing`);
  }
  if (typeof headRef !== "string" || headRef === "") {
    throw new Error(`pull request ${number} head ref is missing`);
  }
  if (typeof headSha !== "string" || headSha === "") {
    throw new Error(`pull request ${number} head sha is missing`);
  }
  const baseRepo = pull.base?.repo?.full_name;
  if (typeof baseRepo !== "string" || baseRepo === "") {
    throw new Error(`pull request ${number} base repo is missing`);
  }
  let headRepo = null;
  if (pull.head?.repo != null) {
    headRepo = pull.head.repo.full_name;
    if (typeof headRepo !== "string" || headRepo === "") {
      throw new Error(`pull request ${number} head repo is missing`);
    }
  }
  if (pull.mergeable !== true && pull.mergeable !== false && pull.mergeable !== null) {
    throw new Error(`pull request ${number} mergeable is missing`);
  }
  const headCommittedAt = commit?.commit?.committer?.date ?? commit?.commit?.author?.date;
  if (typeof headCommittedAt !== "string" || !Number.isFinite(Date.parse(headCommittedAt))) {
    throw new Error(`pull request ${number} head commit date is missing`);
  }
  const behindBy = compare?.behind_by;
  if (!Number.isInteger(behindBy) || behindBy < 0) {
    throw new Error(`pull request ${number} behind_by is missing`);
  }
  const authorLogin = pull.user?.login;
  return {
    number,
    baseRef,
    baseSha,
    headRef,
    headSha,
    headCommittedAt,
    mergeable: pull.mergeable,
    authorLogin: typeof authorLogin === "string" ? authorLogin : "",
    authorBot: pull.user?.type === "Bot",
    headRepo,
    baseRepo,
    behindBy,
  };
}

export function planSync(record, comments, options = {}) {
  if (record.headRepo !== record.baseRepo) return { type: "skip", reason: "fork" };
  if (record.authorBot) return { type: "skip", reason: "bot-author" };
  if (record.mergeable === null) return { type: "wait", reason: "unknown-mergeability" };
  if (record.behindBy === 0) return { type: "current" };
  if (record.behindBy > 0 && headIsFresh(record, options)) {
    return { type: "wait", reason: "head-too-fresh" };
  }
  if (record.behindBy > 0 && record.mergeable === true) {
    return { type: "update", expectedHeadSha: record.headSha };
  }
  if (record.behindBy > 0 && record.mergeable === false) {
    if (hasConflictMarker(comments, record.baseSha)) return { type: "conflict-waiting" };
    return { type: "summon", baseSha: record.baseSha };
  }
  throw new Error(`pull request ${record.number} has no sync plan`);
}

function headIsFresh(record, options) {
  const quietMs = options.quietMs ?? 0;
  if (quietMs === 0) return false;
  const now = options.now ?? Date.now();
  const committedAt = Date.parse(record.headCommittedAt);
  return Number.isFinite(committedAt) && now - committedAt < quietMs;
}

function conflictMarker(baseSha) {
  return `<!-- pr-sync:conflict base=${baseSha} -->`;
}

function hasConflictMarker(comments, baseSha) {
  const marker = conflictMarker(baseSha);
  for (const comment of comments) {
    if (comment && typeof comment.body === "string" && comment.body.includes(marker)) return true;
  }
  return false;
}

function summonBody(record) {
  return (
    `@cursor Merge origin/${record.baseRef} into ${record.headRef}. ` +
    "Do not force-push. Do not merge the pull request. Do not open a new pull request. " +
    "Keep both sides. Run the checks for the files you change.\n" +
    conflictMarker(record.baseSha)
  );
}

function responseText(body) {
  const parts = [];
  if (body && typeof body.message === "string") parts.push(body.message);
  if (body && Array.isArray(body.errors)) {
    for (const error of body.errors) {
      if (typeof error === "string") parts.push(error);
      else if (error && typeof error.message === "string") parts.push(error.message);
    }
  }
  return parts.join("\n");
}

function classifyRejection(body) {
  const text = responseText(body)
    .toLowerCase()
    .replaceAll("\u2019", "'")
    .replaceAll("\u2018", "'");
  if (text.includes("no new commits")) return "current";
  if (
    text.includes("expected head sha") &&
    (text.includes("did not match") || text.includes("didn't match") || text.includes("does not match"))
  ) {
    return "wait";
  }
  if (text.includes("merge conflict")) return "conflict";
  return "";
}

function sanitize(text) {
  return text
    .replace(/github_pat_[a-z0-9_]+/gi, "[token]")
    .replace(/gh[pousr]_[a-z0-9_]+/gi, "[token]");
}

function repoPath(owner, repo) {
  return `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
}

async function readJson(client, url) {
  const response = await client.request("GET", url);
  if (!response || response.status !== 200) {
    const status = response ? response.status : "none";
    const detail = response ? sanitize(responseText(response.body)) : "";
    const suffix = detail ? `: ${detail}` : "";
    throw new Error(`GET ${url} failed with status ${status}${suffix}`);
  }
  return response.body;
}

async function loadComments(client, owner, repo, number) {
  const comments = [];
  for (let page = 1; page <= 10; page += 1) {
    const url = `${repoPath(owner, repo)}/issues/${number}/comments?per_page=100&page=${page}`;
    const body = await readJson(client, url);
    if (!Array.isArray(body)) {
      throw new Error(`comments for pull request ${number} are not a list`);
    }
    comments.push(...body);
    if (body.length < 100) return comments;
  }
  throw new Error(`pull request ${number} has more than 1000 comments`);
}

async function postSummon(client, owner, repo, record, comments, summon) {
  if (hasConflictMarker(comments, record.baseSha)) return { type: "conflict-waiting" };
  if (!summon) return { type: "summon", baseSha: record.baseSha };
  const response = await client.request("POST", `${repoPath(owner, repo)}/issues/${record.number}/comments`, {
    body: summonBody(record),
  });
  if (!response || response.status !== 201) {
    const status = response ? response.status : "none";
    throw new Error(`comment failed for pull request ${record.number} with status ${status}`);
  }
  return { type: "summon", baseSha: record.baseSha };
}

async function applyPlan(client, owner, repo, record, comments, plan, summon) {
  if (plan.type === "update") {
    const response = await client.request(
      "PUT",
      `${repoPath(owner, repo)}/pulls/${record.number}/update-branch`,
      { expected_head_sha: plan.expectedHeadSha },
    );
    if (response && response.status === 202) return { type: "updated" };
    if (response && response.status === 422) {
      const kind = classifyRejection(response.body);
      if (kind === "current") return { type: "current" };
      if (kind === "wait") return { type: "wait", reason: "head-sha-mismatch" };
      if (kind === "conflict") return postSummon(client, owner, repo, record, comments, summon);
      const detail = sanitize(responseText(response.body)) || "unrecognized 422";
      throw new Error(`update-branch rejected pull request ${record.number}: ${detail}`);
    }
    const status = response ? response.status : "none";
    throw new Error(`update-branch failed for pull request ${record.number} with status ${status}`);
  }
  if (plan.type === "summon") return postSummon(client, owner, repo, record, comments, summon);
  return plan;
}

export async function syncRepository({ client, owner, repo, apply = false, summon = false, quietMs = 0, now }) {
  const listed = await readJson(client, `${repoPath(owner, repo)}/pulls?state=open&per_page=100`);
  if (!Array.isArray(listed)) throw new Error("open pull requests response is not a list");
  if (listed.length === 100) throw new Error("open pull request page is full at 100");

  const options = { quietMs, now };
  const results = [];
  for (const item of listed) {
    if (!item || !Number.isInteger(item.number)) {
      throw new Error("open pull request number is missing");
    }
    const pull = await readJson(client, `${repoPath(owner, repo)}/pulls/${item.number}`);
    const headSha = pull?.head?.sha;
    const baseSha = pull?.base?.sha;
    if (typeof headSha !== "string" || typeof baseSha !== "string") {
      throw new Error(`pull request ${item.number} is missing a sha`);
    }
    const commit = await readJson(client, `${repoPath(owner, repo)}/commits/${encodeURIComponent(headSha)}`);
    const compare = await readJson(
      client,
      `${repoPath(owner, repo)}/compare/${encodeURIComponent(baseSha)}...${encodeURIComponent(headSha)}`,
    );
    const comments = await loadComments(client, owner, repo, item.number);
    const record = parsePullRequest(pull, commit, compare);
    const plan = planSync(record, comments, options);
    const result = apply ? await applyPlan(client, owner, repo, record, comments, plan, summon) : plan;
    results.push({ number: record.number, plan, result });
  }
  return { results };
}

export function parseArgs(argv, env = {}) {
  let apply = false;
  let summon = false;
  let quietMs = 0;
  let repo = env.GITHUB_REPOSITORY ?? "";
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--apply") {
      apply = true;
      continue;
    }
    if (arg === "--summon") {
      summon = true;
      continue;
    }
    if (arg === "--quiet-ms") {
      const value = argv[index + 1];
      if (value === undefined || !/^[0-9]+$/.test(value)) {
        throw new Error("--quiet-ms expects a non-negative integer");
      }
      quietMs = Number(value);
      index += 1;
      continue;
    }
    if (arg === "--repo") {
      const value = argv[index + 1];
      if (value === undefined || !/^[^/\s]+\/[^/\s]+$/.test(value)) {
        throw new Error("--repo expects owner/name");
      }
      repo = value;
      index += 1;
      continue;
    }
    throw new Error(`unknown argument: ${arg}`);
  }
  if (!/^[^/\s]+\/[^/\s]+$/.test(repo)) {
    throw new Error("--repo or GITHUB_REPOSITORY is required");
  }
  const slash = repo.indexOf("/");
  return {
    apply,
    summon,
    quietMs,
    owner: repo.slice(0, slash),
    repo: repo.slice(slash + 1),
  };
}

function createGitHubClient(token, fetchImpl) {
  return {
    async request(method, url, body) {
      if (!url.startsWith(`${API}/`)) throw new Error("refusing a non-GitHub URL");
      const headers = {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "User-Agent": "fitness-app-pr-sync",
        "X-GitHub-Api-Version": "2022-11-28",
      };
      const init = { method, headers, redirect: "error" };
      if (body !== undefined) {
        headers["Content-Type"] = "application/json";
        init.body = JSON.stringify(body);
      }
      const response = await fetchImpl(url, init);
      const text = await response.text();
      let parsed = null;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = { message: text.slice(0, 300) };
        }
      }
      return { status: response.status, body: parsed };
    },
  };
}

export async function run(argv, io = {}) {
  const stdout = io.stdout ?? ((text) => console.log(text));
  const stderr = io.stderr ?? ((text) => console.error(text));
  const env = io.env ?? process.env;
  try {
    const args = parseArgs(argv, env);
    const token = env.GH_TOKEN || env.GITHUB_TOKEN || "";
    if (!token) {
      stderr("GH_TOKEN or GITHUB_TOKEN is required");
      return 1;
    }
    const client = io.request ? { request: io.request } : createGitHubClient(token, io.fetch ?? globalThis.fetch);
    const report = await syncRepository({
      client,
      owner: args.owner,
      repo: args.repo,
      apply: args.apply,
      summon: args.summon,
      quietMs: args.quietMs,
      now: io.now,
    });
    const printed = report.results.map((item) =>
      args.apply ? { number: item.number, plan: item.plan, result: item.result } : { number: item.number, plan: item.plan },
    );
    stdout(JSON.stringify(printed, null, 2));
    return 0;
  } catch (error) {
    stderr(sanitize(error instanceof Error ? error.message : "sync failed"));
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exit(await run(process.argv.slice(2)));
}
