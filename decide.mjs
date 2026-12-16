// Reads what each machine saw (check.sh) and opens, replaces or closes the alarm.
//   DOWN:   an address failed from every machine.
//   PARTLY: an address failed from some machines and answered others.
// A DOWN alarm stays DOWN until every machine gets an answer, so a long outage doesn't send an email
// each time one machine gets through. A PARTLY alarm that becomes a full outage is replaced by DOWN.
// The titles are read by /admin on the website (lib/status-alarm.ts there).
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

/**
 * A machine the hosting company blocks: not one address answers it, not even with a refusal. Hostinger
 * blocks internet addresses with a bad reputation, and GitHub's shared machines sometimes get one
 * (confirmed by Hostinger on 2026-12-16). Shoppers are not affected.
 */
const silent = (look) => look.results.length > 0 && look.results.every((result) => !result.ok && result.silent);
/** This many other machines must reach everything before a silent one is left out. */
const PROOF = 2;

/** What the machines saw together: { kind: "ok" | "partly" | "down" | "unknown", failing, places, blocked }. */
export function judge(looks) {
  const online = looks.filter((look) => look.online);
  if (!online.length) return { kind: "unknown", failing: [], places: online, blocked: [] };
  const reached = online.filter((look) => look.results.every((result) => result.ok)).length;
  const blocked = reached >= PROOF ? online.filter(silent) : [];
  const places = online.filter((look) => !blocked.includes(look));
  const names = [...new Set(places.flatMap((place) => place.results.map((result) => result.name)))];
  const rows = names.map((name) => ({ name, failed: places.filter((place) => place.results.some((result) => result.name === name && !result.ok)).length }));
  const everywhere = rows.filter((row) => row.failed === places.length);
  if (everywhere.length) return { kind: "down", failing: everywhere, places, blocked };
  const some = rows.filter((row) => row.failed > 0);
  return { kind: some.length ? "partly" : "ok", failing: some, places, blocked };
}

const more = (failing) => `${failing[0].name}${failing.length > 1 ? ` (and ${failing.length - 1} more)` : ""}`;

export function titleOf({ kind, failing, places }) {
  if (kind === "down") return `DOWN: ${more(failing)}`;
  const worst = Math.max(...failing.map((row) => row.failed));
  return `PARTLY: ${more(failing)}, not reached from ${worst} of ${places.length} places`;
}

export function bodyOf({ kind, places }) {
  const lines = [
    kind === "down"
      ? (places.length > 1 ? `**Down:** no place got through (${places.length} looked).` : "**Down:** only one place could look this time, and it got no answer.")
      : "**Reached from some places only.** This is usually a connection problem at the hosting company or on the way to it, not a crash, so a restart is unlikely to help. It can also be a short outage that ended while the other places were looking.",
    "",
    ...places.flatMap((place) => [
      `**${place.place}**, ${place.at}`,
      ...place.results.map((result) => `- ${result.ok ? "answered" : "**failed**"}: ${result.name}${result.ok ? "" : `, ${result.why} (3 tries). Address: ${result.url}`}`),
      "",
    ]),
    "This closes by itself when every place gets an answer.",
  ];
  return lines.join("\n");
}

/** What to do, given the alarm that is open now ({ number, title } or null). */
export function plan(verdict, open) {
  const openKind = !open ? null : open.title.startsWith("PARTLY:") ? "partly" : "down";
  if (verdict.kind === "unknown") return { action: "nothing", why: "No machine had a working internet connection, so this look doesn't count." };
  if (verdict.kind === "ok") return open ? { action: "close" } : { action: "nothing", why: "Every place got an answer." };
  if (!open) return { action: "open" };
  if (openKind === "partly" && verdict.kind === "down") return { action: "replace" };
  return { action: "nothing", why: `Alarm #${open.number} stays open.` };
}

function main(folder) {
  const gh = (...args) => execFileSync("gh", args, { encoding: "utf8" }).trim();
  const looks = readdirSync(folder, { recursive: true }).filter((file) => file.endsWith(".json")).map((file) => JSON.parse(readFileSync(`${folder}/${file}`, "utf8")));
  const verdict = judge(looks);
  const open = JSON.parse(gh("issue", "list", "--state", "open", "--label", "down", "--json", "number,title"))[0] || null;
  const todo = plan(verdict, open);
  const now = `${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
  for (const look of verdict.blocked) console.log(`Not counted: ${look.place} gets no answer at all while others reach everything (blocked by the hosting company).`);
  console.log(`Seen from ${verdict.places.length} place(s): ${verdict.kind}. Doing: ${todo.action}. ${todo.why || ""}`);
  const create = () => {
    try { gh("label", "create", "down", "--color", "B60205", "--description", "Something is not answering"); } catch { /* it exists */ }
    writeFileSync("body.md", bodyOf(verdict));
    console.log(gh("issue", "create", "--title", titleOf(verdict), "--label", "down", "--body-file", "body.md"));
  };
  if (todo.action === "close") gh("issue", "close", String(open.number), "--comment", `Back up: every place (${verdict.places.length}) got an answer at ${now}.`);
  if (todo.action === "open") create();
  // The new alarm first: if GitHub fails halfway, an alarm is still open.
  if (todo.action === "replace") { create(); gh("issue", "close", String(open.number), "--comment", `No place gets an answer any more (${now}). A DOWN alarm replaces this one.`); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv[2] || "looks");
