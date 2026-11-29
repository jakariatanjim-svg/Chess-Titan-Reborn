#!/usr/bin/env node
/**
 * Calculates the next release version from the repository's version tags.
 *
 * - Tags are the single source of truth: vX.Y (minor 0-9) or vX.Y.Z when the
 *   project has been switched to three-part versions.
 * - --label prints the version a release would create without changing anything
 *   (used by the test-build workflow).
 * - INPUT_OVERRIDE (workflow input) forces a version and its dot format.
 */
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

const TAG = /^v(0|[1-9][0-9]*)\.([0-9])(?:\.([0-9]))?$/;
const args = new Set(process.argv.slice(2));
const labelOnly = args.has("--label");

function parseTag(tag) {
  const match = TAG.exec((tag ?? "").trim());
  if (!match) return null;
  return {
    parts: match[3] === undefined
      ? [Number(match[1]), Number(match[2])]
      : [Number(match[1]), Number(match[2]), Number(match[3])],
  };
}

function compare(left, right) {
  const length = Math.max(left.parts.length, right.parts.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (left.parts[index] ?? 0) - (right.parts[index] ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

/** One step forward inside the active format, rolling 9 -> next whole number. */
function increment(version) {
  const parts = [...version.parts];
  if (parts.length === 2) {
    if (parts[1] < 9) parts[1] += 1;
    else {
      parts[0] += 1;
      parts[1] = 0;
    }
    return { parts };
  }
  if (parts[2] < 9) parts[2] += 1;
  else if (parts[1] < 9) {
    parts[1] += 1;
    parts[2] = 0;
  } else {
    parts[0] += 1;
    parts[1] = 0;
    parts[2] = 0;
  }
  return { parts };
}

function parseOverride(raw) {
  const value = raw.trim().replace(/^v/i, "");
  if (!value) return null;
  let match = /^(\d+)$/.exec(value);
  if (match) return { parts: [Number(match[1]), 0] };
  match = /^(\d+)\.(\d)$/.exec(value);
  if (match) return { parts: [Number(match[1]), Number(match[2])] };
  match = /^(\d+)\.(\d)\.(\d)$/.exec(value);
  if (match) return { parts: [Number(match[1]), Number(match[2]), Number(match[3])] };
  throw new Error(
    `The version override "${raw}" is not valid. Use X.Y (e.g. 4.2) or X.Y.Z (e.g. 4.2.0), with each part 0-9 after the first.`,
  );
}

function formatVersion(version) {
  return version.parts.join(".");
}

const tags = execFileSync("git", ["tag", "--list"], { encoding: "utf8" })
  .split("\n")
  .map((tag) => ({ tag: tag.trim(), version: parseTag(tag) }))
  .filter((entry) => entry.version !== null);

const highest = tags.reduce(
  (best, entry) => (!best || compare(entry.version, best.version) > 0 ? entry : best),
  null,
);

const overrideInput = (process.env.INPUT_OVERRIDE ?? "").trim();
const override = overrideInput ? parseOverride(overrideInput) : null;
let warning = "";

let next;
if (override) {
  next = override;
  if (highest && compare(override, highest.version) < 0) {
    warning = `The override v${formatVersion(override)} is lower than the highest existing version v${formatVersion(highest.version)}.`;
  }
} else if (highest) {
  next = increment(highest.version);
} else {
  next = { parts: [1, 0] };
}

// Never reuse a tag: keep stepping forward until the candidate is free.
while (tags.some((entry) => formatVersion(entry.version) === formatVersion(next))) {
  next = increment(next);
  if (override) {
    // An explicit override that already exists is a mistake, not something to bump.
    throw new Error(`The tag v${formatVersion(next)} already exists. Choose another override.`);
  }
}

const version = formatVersion(next);
const tag = `v${version}`;
const format = next.parts.length === 2 ? "X.Y" : "X.Y.Z";

if (warning) console.warn(`::warning::${warning}`);
console.log(`Next version: ${tag} (${format} format${labelOnly ? ", label only" : ""})`);

if (process.env.GITHUB_OUTPUT) {
  appendFileSync(
    process.env.GITHUB_OUTPUT,
    `version=${version}\ntag=${tag}\nformat=${format}\nwarning=${warning.replace(/\n/g, " ")}\n`,
  );
}
