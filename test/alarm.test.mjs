import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { bodyOf, judge, plan, titleOf } from "../decide.mjs";

const root = path.resolve(import.meta.dirname, "..");
const look = (place, fails = [], online = true) => ({ place, online, at: "2026-12-15 07:54:00 UTC", results: ["App", "Demo", "Site"].map((name) => ({ name, url: `https://example.com/${name}`, ok: !fails.includes(name), why: fails.includes(name) ? "could not connect" : "" })) });
const all = ["App", "Demo", "Site"];

test("down only when every machine fails; partly when some do", () => {
  const down = judge([look("A", all), look("B", all), look("C", all), look("D", all)]);
  assert.equal(titleOf(down), "DOWN: App (and 2 more)");
  const partly = judge([look("A", all), look("B"), look("C"), look("D")]);
  assert.equal(titleOf(partly), "PARTLY: App (and 2 more), not reached from 1 of 4 places");
  assert.match(bodyOf(partly), /\*\*A\*\*[\s\S]*\*\*failed\*\*: App, could not connect/);
  assert.equal(titleOf(judge([look("A", ["App"]), look("B", ["App", "Site"])])), "DOWN: App", "the app is down everywhere, the website only from one place");
  assert.equal(judge([look("A"), look("B")]).kind, "ok");
});

test("a machine without internet doesn't count", () => {
  assert.equal(judge([look("A", all, false), look("B"), look("C")]).kind, "ok");
  assert.equal(judge([look("A", all, false)]).kind, "unknown");
  assert.equal(plan(judge([look("A", all, false)]), { number: 1, title: "DOWN: App" }).action, "nothing", "and never closes an alarm");
});

test("a machine the hosting company blocks is left out, when two others reach everything", () => {
  const blocked = (place) => { const seen = look(place, all); seen.results.forEach((result) => { result.silent = true; }); return seen; };
  assert.equal(judge([blocked("A"), look("B"), look("C"), look("D")]).kind, "ok");
  const two = judge([blocked("A"), blocked("B"), look("C"), look("D")]);
  assert.equal(two.kind, "ok");
  assert.equal(two.blocked.length, 2);
  assert.equal(plan(two, { number: 1, title: "PARTLY: App" }).action, "close", "and doesn't keep an alarm open");
  assert.equal(judge([blocked("A"), blocked("B"), blocked("C"), look("D")]).kind, "partly", "most machines failing is still an alarm");
  assert.equal(judge([blocked("A"), blocked("B"), blocked("C"), blocked("D")]).kind, "down");
  assert.equal(judge([blocked("A"), look("B", ["App"]), look("C", ["App"]), look("D", ["App"])]).kind, "down", "an app that is down is still down");
  assert.equal(judge([look("A", all), look("B"), look("C"), look("D")]).kind, "partly", "an error or a refusal always counts");
  const half = blocked("A"); half.results[0] = { ...half.results[0], ok: true, silent: false };
  assert.equal(judge([half, look("B"), look("C")]).kind, "partly", "some addresses answering is not a block");
});

test("what happens to the alarm", () => {
  const down = judge([look("A", all), look("B", all)]), partly = judge([look("A", all), look("B")]), ok = judge([look("A"), look("B")]);
  const openDown = { number: 1, title: "DOWN: App" }, openPartly = { number: 2, title: "PARTLY: App, not reached from 1 of 4 places" };
  assert.equal(plan(down, null).action, "open");
  assert.equal(plan(partly, null).action, "open");
  assert.equal(plan(ok, null).action, "nothing");
  assert.equal(plan(down, openDown).action, "nothing", "no second email");
  assert.equal(plan(partly, openDown).action, "nothing", "DOWN stays until every place answers");
  assert.equal(plan(down, openPartly).action, "replace");
  assert.equal(plan(ok, openDown).action, "close");
  assert.equal(plan(ok, openPartly).action, "close");
});

// The real scripts, against local servers and a stand-in "gh".
const run = (cmd, args, env, cwd) => new Promise((resolve) => {
  const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env } });
  let out = ""; child.stdout.on("data", (d) => (out += d)); child.stderr.on("data", (d) => (out += d));
  child.on("close", (code) => resolve({ code, out }));
});
const serve = (handler) => new Promise((resolve) => { const server = createServer(handler).listen(0, "127.0.0.1", () => resolve({ server, url: `http://127.0.0.1:${server.address().port}` })); });

test("check.sh, watch.sh and decide.mjs together", async () => {
  let broken = false;
  const { server, url } = await serve((req, res) => {
    if (req.url === "/trace") return res.end("ip=203.0.113.7\ncolo=YYZ\nloc=CA\n");
    if (broken && req.url === "/slow") return; // never answers
    if (broken && req.url === "/app") { res.statusCode = 502; return res.end("bad"); }
    res.end(req.url === "/odd" && broken ? "something else" : "hello world");
  });
  const dir = mkdtempSync(path.join(tmpdir(), "alarm-"));
  mkdirSync(path.join(dir, "bin")); mkdirSync(path.join(dir, "looks"));
  // gh issue list prints open.json; everything else is written down.
  writeFileSync(path.join(dir, "bin/gh"), `#!/bin/bash\nif [ "$1 $2" = "issue list" ]; then if [[ "$*" == *"--jq length"* ]]; then jq length "${dir}/open.json"; else cat "${dir}/open.json"; fi; else echo "$*" >> "${dir}/gh.log"; fi\n`);
  chmodSync(path.join(dir, "bin/gh"), 0o755);
  const setOpen = (list) => writeFileSync(path.join(dir, "open.json"), JSON.stringify(list));
  const log = () => (existsSync(path.join(dir, "gh.log")) ? readFileSync(path.join(dir, "gh.log"), "utf8") : "");
  writeFileSync(path.join(dir, "checks"), `App|${url}/app|hello\nSlow|${url}/slow|hello\nOdd|${url}/odd|hello\n`);
  const output = path.join(dir, "output");
  const env = { PATH: `${dir}/bin:${process.env.PATH}`, CHECKS_FILE: path.join(dir, "checks"), TRACE_URL: `${url}/trace`, PAUSE: "0", MAX_TIME: "1", EVERY: "1", OPEN_WAIT: "0", GITHUB_OUTPUT: output };
  const file = path.join(dir, "looks", "look-watch.json");
  const asked = () => existsSync(output) && readFileSync(output, "utf8").includes("look=yes");
  try {
    setOpen([]);
    const good = await run("bash", ["watch.sh", file], { ...env, MINUTES: "0" }, root);
    assert.equal(good.code, 0, good.out);
    assert.equal(asked(), false);
    assert.equal(JSON.parse(readFileSync(file, "utf8")).place, "YYZ, CA (203.0.113.7)");

    broken = true;
    const bad = await run("bash", ["watch.sh", file], { ...env, MINUTES: "1" }, root);
    assert.equal(asked(), true, bad.out);
    const why = JSON.parse(readFileSync(file, "utf8")).results.map((row) => row.why);
    assert.equal(why[0], "answered with error 502");
    assert.match(why[1], /no answer|could not connect/);
    assert.deepEqual(JSON.parse(readFileSync(file, "utf8")).results.map((row) => row.silent), [false, true, false]);
    assert.equal(why[2], "answered, but not with the expected content");

    const decided = await run("node", [path.join(root, "decide.mjs"), path.join(dir, "looks")], env, dir);
    assert.equal(decided.code, 0, decided.out);
    assert.match(log(), /issue create --title DOWN: App \(and 2 more\) --label down/);

    broken = false; setOpen([{ number: 7, title: "DOWN: App (and 2 more)" }]);
    writeFileSync(output, "");
    await run("bash", ["watch.sh", file], { ...env, MINUTES: "1" }, root);
    assert.equal(asked(), true, "an open alarm that answers again asks the other machines");
    await run("node", [path.join(root, "decide.mjs"), path.join(dir, "looks")], env, dir);
    assert.match(log(), /issue close 7 --comment Back up: every place \(1\) got an answer/);
  } finally { server.closeAllConnections(); server.close(); }
});
