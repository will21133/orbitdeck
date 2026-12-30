import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// src/i18n.ts
var lang = "en";
var L = (en, zh) => lang === "zh" ? zh : en;
// src/github.ts
/** Only what a GitHub name can be: nothing else goes into an address */
function clean(s) {
	const m = s.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:github\.com\/)?@?([a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38})(?:[/?#].*)?$/i);
	return m ? m[1] : null;
}
var Lost = class extends Error {};
/** Reads the public account. Ten minutes long the answer is kept, because GitHub allows 60 questions an hour. */
async function read(name, ask = fetch) {
	const key = `orbitdeck.github.${name.toLowerCase()}`;
	try {
		const x = JSON.parse(sessionStorage.getItem(key) ?? "null");
		if (x && Date.now() - x.at < 6e5) return x.v;
	} catch {}
	const get = async (path) => {
		let r;
		try {
			r = await ask(path.startsWith("https:") ? path : `https://api.github.com/users/${name}${path}`, {
				headers: { accept: "application/vnd.github+json" },
				referrerPolicy: "no-referrer",
				credentials: "omit"
			});
		} catch {
			throw new Lost(L("GitHub cannot be reached. Is the internet there?", "连不上 GitHub，请检查网络。"));
		}
		if (r.status === 404) throw new Lost(L(`There is no “${name}” on GitHub.`, `GitHub 上没有“${name}”。`));
		if (r.status === 403 || r.status === 429) {
			const m = Math.max(1, Math.ceil((Number(r.headers.get("x-ratelimit-reset")) * 1e3 - Date.now()) / 6e4));
			throw new Lost(L(`GitHub allows 60 questions an hour from one place, and they are used up.${m < 61 ? ` Try again in ${m} min.` : ""}`, `GitHub 限制每小时查询 60 次，现在用完了。${m < 61 ? `请 ${m} 分钟后再试。` : "请稍后再试。"}`));
		}
		if (!r.ok) throw new Lost(L(`GitHub answers with an error (${r.status}).`, `GitHub 返回了错误（${r.status}）。`));
		return r.json();
	};
	const user = await get("");
	const pages = Math.min(3, Math.max(1, Math.ceil(user.public_repos / 100)));
	const known = user.public_repos > pages * 100 ? get(`https://api.github.com/search/repositories?q=user:${name}+fork:false&sort=stars&per_page=100`).then((x) => x.items ?? [], () => []) : [];
	const [events, best, ...repos] = await Promise.all([
		get("/events/public?per_page=60").catch(() => []),
		known,
		...Array.from({ length: pages }, (_, i) => get(`/repos?per_page=100&sort=pushed&page=${i + 1}`))
	]);
	const slim = (o, k) => Object.fromEntries(k.map((x) => [x, o[x]]));
	const v = {
		user: slim(user, [
			"login",
			"name",
			"public_repos",
			"followers",
			"created_at",
			"type"
		]),
		more: user.public_repos > pages * 100,
		repos: [...new Map([...repos.flat(), ...best].map((r) => [r.full_name, r])).values()].map((r) => slim(r, [
			"name",
			"full_name",
			"description",
			"stargazers_count",
			"forks_count",
			"language",
			"pushed_at",
			"created_at",
			"fork",
			"archived",
			"html_url"
		])),
		events: events.map((e) => ({
			type: e.type,
			repo: { name: e.repo.name },
			created_at: e.created_at
		}))
	};
	try {
		sessionStorage.setItem(key, JSON.stringify({
			at: Date.now(),
			v
		}));
	} catch {}
	return v;
}
// card/main.ts
var WORLDS = [
	"stars",
	"abyss",
	"city"
], THEMES = [
	"perihelion",
	"glacier",
	"phosphor",
	"redshift"
];
var env = (k, d) => process.env[`CARD_${k}`]?.trim() || d;
var pick = (k, l) => {
	const v = env(k, l[0]).toLowerCase();
	if (!l.includes(v)) throw new Error(`${k.toLowerCase()} is “${v}”. Possible: ${l.join(", ")}`);
	return v;
};
function chrome() {
	const f = [process.env.CHROME_PATH, ...process.platform === "darwin" ? [
		"Google Chrome",
		"Chromium",
		"Microsoft Edge",
		"Brave Browser"
	].map((n) => `/Applications/${n}.app/Contents/MacOS/${n}`) : process.platform === "win32" ? ["C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe", "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe"] : [
		"/usr/bin/google-chrome",
		"/usr/bin/google-chrome-stable",
		"/usr/bin/chromium",
		"/usr/bin/chromium-browser",
		"/snap/bin/chromium"
	]].find((p) => p && existsSync(p));
	if (!f) throw new Error("No Chrome was found. Set CHROME_PATH.");
	return f;
}
/** Whether a program has ended, after waiting for it at most so long */
var ended = (p, ms) => new Promise((ok) => {
	const over = () => p.exitCode !== null || p.signalCode !== null;
	if (over() || !ms) return ok(over());
	const t = setTimeout(() => ok(over()), ms);
	p.once("exit", () => {
		clearTimeout(t);
		ok(true);
	});
});
/** Runs the script in an empty page and gives back what it answers */
async function draw(script, call) {
	const dir = mkdtempSync(join(tmpdir(), "orbitdeck-card-"));
	const p = spawn(chrome(), [
		"--headless=new",
		"--remote-debugging-port=0",
		`--user-data-dir=${dir}`,
		"--no-first-run",
		"--no-default-browser-check",
		"--hide-scrollbars",
		"--mute-audio",
		"--force-device-scale-factor=1",
		"--use-angle=swiftshader",
		"--enable-unsafe-swiftshader",
		"--ignore-gpu-blocklist",
		...process.platform === "linux" ? ["--no-sandbox", "--disable-dev-shm-usage"] : [],
		"about:blank"
	], { stdio: [
		"ignore",
		"ignore",
		"pipe"
	] });
	let said = "";
	p.stderr.on("data", (d) => {
		said = (said + d).slice(-3e3);
	});
	const limit = setTimeout(() => p.kill("SIGKILL"), 24e4);
	try {
		const f = join(dir, "DevToolsActivePort");
		for (let i = 0; !existsSync(f) || !readFileSync(f, "utf8").includes("\n"); i++) {
			if (i > 300 || p.exitCode !== null) throw new Error(`Chrome did not start. ${said}`);
			await new Promise((r) => setTimeout(r, 100));
		}
		const port = readFileSync(f, "utf8").split("\n")[0];
		const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((x) => x.type === "page");
		const ws = new WebSocket(tab.webSocketDebuggerUrl), wait = /* @__PURE__ */ new Map();
		let n = 0, gone = () => {};
		const end = new Promise((_, no) => {
			gone = no;
		});
		ws.onmessage = (m) => {
			const x = JSON.parse(String(m.data));
			wait.get(x.id)?.(x);
		};
		ws.onclose = () => gone(/* @__PURE__ */ new Error(`Chrome stopped. ${said}`));
		await new Promise((ok, no) => {
			ws.onopen = () => ok();
			ws.onerror = () => no(/* @__PURE__ */ new Error("Chrome does not answer."));
		});
		const run = async (expression) => {
			const x = await Promise.race([end, new Promise((ok) => {
				wait.set(++n, ok);
				ws.send(JSON.stringify({
					id: n,
					method: "Runtime.evaluate",
					params: {
						expression,
						awaitPromise: true,
						returnByValue: true
					}
				}));
			})]);
			const e = x.error ?? x.result?.exceptionDetails;
			if (e) throw new Error(e.exception?.description ?? e.message ?? e.text);
			return x.result.result.value;
		};
		await run(script);
		const v = await run(call);
		end.catch(() => {});
		ws.send(JSON.stringify({
			id: ++n,
			method: "Browser.close"
		}));
		await ended(p, 5e3);
		return v;
	} finally {
		clearTimeout(limit);
		if (!await ended(p, 0)) p.kill("SIGKILL"), await ended(p, 3e3);
		try {
			rmSync(dir, {
				recursive: true,
				force: true,
				maxRetries: 10,
				retryDelay: 100
			});
		} catch {}
	}
}
try {
	const user = clean(env("USER", ""));
	if (!user) throw new Error("user must be a GitHub name.");
	const wish = {
		world: pick("WORLD", WORLDS),
		theme: pick("THEME", THEMES),
		lang: pick("LANG", ["en", "zh"]),
		seconds: 6,
		fps: 10,
		quality: .6
	};
	const token = process.env.CARD_TOKEN;
	const ask = (u, o) => fetch(u, {
		...o,
		headers: {
			...o?.headers,
			"user-agent": "orbitdeck-card",
			...token && String(u).startsWith("https://api.github.com/") ? { authorization: `Bearer ${token}` } : {}
		}
	});
	const account = await read(user, ask);
	if (process.platform === "linux" && process.env.GITHUB_ACTIONS && (wish.lang === "zh" || /[\u3040-\u9fff\uac00-\ud7af]/.test(JSON.stringify([account.user.name, account.repos.map((x) => x.name)])))) try {
		execFileSync("sudo", [
			"sh",
			"-c",
			"apt-get update -qq && apt-get install -y -qq --no-install-recommends fonts-noto-cjk"
		], {
			stdio: "ignore",
			timeout: 18e4
		});
	} catch {
		console.log("::warning::The font for Chinese letters could not be installed.");
	}
	const t = Date.now(), r = await draw(readFileSync(join(import.meta.dirname, "page.js"), "utf8"), `make(${JSON.stringify(account)}, ${JSON.stringify(wish)})`);
	const out = env("OUT", "orbitdeck-card");
	mkdirSync(out, { recursive: true });
	const moving = Buffer.from(r.moving, "base64"), still = Buffer.from(r.still, "base64");
	writeFileSync(join(out, "orbitdeck.webp"), moving);
	writeFileSync(join(out, "orbitdeck.png"), still);
	console.log(`${account.user.login}: ${r.planets} planets, ${r.ships} ships, ${r.frames} pictures in ${Math.round((Date.now() - t) / 1e3)} s. ${out}/orbitdeck.webp ${Math.round(moving.length / 1024)} KB, orbitdeck.png ${Math.round(still.length / 1024)} KB`);
} catch (e) {
	console.error(`::error::${String(e.message ?? e).replace(/\s+/g, " ").slice(0, 900)}`);
	process.exitCode = 1;
}
export {};
