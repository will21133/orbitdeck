//! AI coding agents at work on this computer, from the logs they keep themselves (Claude Code, Codex, Gemini CLI, Qwen Code).
//! Others that keep none are told by their process alone: that they are there, where, and whether they are busy.
//! Only what they do is taken: the tool, the name of a file, the name of a program. Never what was written to them or by them.
use serde::Serialize;
use serde_json::Value;
use std::collections::HashMap;
use std::fs::File;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const RECENT: Duration = Duration::from_secs(15 * 60);
const TAIL: u64 = 400_000;
/// The folder in which Orbitdeck asks an AI
pub const ASK: &str = "orbitdeck-ask";

/// Which AI tool a process is. `cmd` are its own words; nothing of them is kept.
pub fn known(name: &str, cmd: &[String]) -> Option<&'static str> {
    const NAMES: [(&str, &str); 14] = [("opencode", "opencode"), ("aider", "aider"), ("goose", "goose"), ("cursor-agent", "cursor"), ("copilot", "copilot"), ("amp", "amp"), ("crush", "crush"), ("droid", "droid"), ("kimi", "kimi"), ("kimi-cli", "kimi"), ("kiro-cli", "kiro"), ("auggie", "auggie"), ("openhands", "openhands"), ("plandex", "plandex")];
    const PACKS: [(&str, &str); 5] = [("/node_modules/@github/copilot", "copilot"), ("/node_modules/@sourcegraph/amp", "amp"), ("/node_modules/opencode-ai/", "opencode"), ("/node_modules/@augmentcode/auggie", "auggie"), ("/cursor-agent/", "cursor")];
    let stem = |s: &str| { let b = base(s); b.strip_suffix(".exe").or(b.strip_suffix(".js")).or(b.strip_suffix(".py")).unwrap_or(&b).to_lowercase() };
    let is = |s: &str| NAMES.iter().find(|(n, _)| *n == s).map(|(_, k)| *k);
    let first = cmd.first().map(|s| stem(s)).unwrap_or_default();
    if let Some(k) = is(&stem(name)).or_else(|| is(&first)) {
        return Some(k);
    }
    if !["node", "bun", "deno"].contains(&first.as_str()) && !first.starts_with("python") {
        return None;
    }
    let script = cmd.iter().skip(1).find(|s| !s.starts_with('-'))?.replace('\\', "/");
    PACKS.iter().find(|(p, _)| script.contains(p)).map(|(_, k)| *k).or_else(|| is(&stem(&script)))
}
pub fn present(kind: &'static str, pid: u32, dir: &str, cpu: f32, age: u64) -> Agent {
    let last = now();
    Agent { id: format!("process-{pid}"), kind, project: base(dir), dir: dir.into(), model: String::new(), state: if cpu > 3.0 { "working" } else { "present" }, parent: None, steps: vec![], count: 0, tokens: 0, last: last.saturating_sub(age.min(60) * 1000) }
}

#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Step {
    pub tool: String,
    pub target: String,
    pub at: u64,
}
#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct Agent {
    pub id: String,
    pub kind: &'static str,
    pub project: String,
    /// The folder it works in, to find its tab
    pub dir: String,
    pub model: String,
    /// working, waiting (for the person), idle; present: known by its process only, and quiet
    pub state: &'static str,
    pub parent: Option<String>,
    pub steps: Vec<Step>,
    /// Steps and written tokens seen since Orbitdeck looks
    pub count: u32,
    pub tokens: u64,
    pub last: u64,
}
struct Log {
    path: PathBuf,
    at: u64,
    rest: Vec<u8>,
    a: Agent,
    said: std::collections::HashSet<String>,
}
#[derive(Default)]
pub struct Watcher {
    logs: HashMap<PathBuf, Log>,
    looked: Option<Instant>,
    roots: Option<PathBuf>,
}
fn now() -> u64 {
    SystemTime::now().duration_since(UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0)
}
fn base(s: &str) -> String {
    s.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or("").chars().take(48).collect()
}
/// The words of each part of a command line. What stands in quotes is one word, whatever is in it.
fn words(cmd: &str) -> Vec<Vec<String>> {
    let (mut out, mut part, mut w, mut quote) = (vec![], vec![], String::new(), None::<char>);
    let mut c = cmd.chars();
    while let Some(x) = c.next() {
        match (quote, x) {
            (Some(q), _) if x == q => quote = None,
            (Some('"') | None, '\\') => w.extend(c.next()),
            (Some(_), _) => w.push(x),
            (None, '\'' | '"') => quote = Some(x),
            (None, ' ' | '\t' | '\n' | ';' | '|' | '&') => {
                if !w.is_empty() {
                    part.push(std::mem::take(&mut w));
                }
                if !matches!(x, ' ' | '\t') && !part.is_empty() {
                    out.push(std::mem::take(&mut part));
                }
            }
            _ => w.push(x),
        }
    }
    // A quote that never ends: better nothing than a piece of it
    if quote.is_none() && !w.is_empty() {
        part.push(w);
    }
    out.push(part);
    out
}
/// "cd x && FOO=1 /usr/bin/git push secret" becomes "git"
pub fn program(cmd: &str) -> String {
    const PASS: [&str; 12] = ["sudo", "time", "env", "exec", "nohup", "command", "if", "for", "while", "do", "then", "timeout"];
    for part in words(cmd) {
        for w in part {
            // What stands in $(…) may be anything
            if w.contains("$(") || w.contains('`') {
                return String::new();
            }
            let w = w.trim_matches(['(', ')', '{', '}']);
            if w.is_empty() || (w.contains('=') && !w.starts_with('/')) || w.starts_with(['$', '#', '<', '>', '-']) || PASS.contains(&w) || w.chars().all(|c| c.is_ascii_digit()) {
                continue;
            }
            if ["cd", "export", "set", "source", "."].contains(&w) {
                break;
            }
            let b = base(w);
            return if !b.is_empty() && b.len() <= 24 && b.chars().all(|c| c.is_alphanumeric() || "-_.+".contains(c)) { b } else { String::new() };
        }
    }
    String::new()
}
fn target(input: &Value) -> String {
    for k in ["file_path", "path", "notebook_path", "filePath"] {
        if let Some(s) = input.get(k).and_then(Value::as_str) {
            return base(s);
        }
    }
    for k in ["command", "cmd"] {
        match input.get(k) {
            Some(Value::String(s)) => return program(s),
            Some(Value::Array(a)) => {
                let w: Vec<&str> = a.iter().filter_map(Value::as_str).collect();
                // ["bash", "-lc", "git status"]
                return if w.len() >= 3 && w[1].starts_with('-') { program(w[2]) } else { program(&w.join(" ")) };
            }
            _ => {}
        }
    }
    if let Some(u) = input.get("url").and_then(Value::as_str) {
        return u.split("://").nth(1).unwrap_or("").split(['/', '?', ':']).next().unwrap_or("").chars().take(40).collect();
    }
    String::new()
}
/// mcp__server__tool becomes "server · tool"
fn tool(name: &str) -> String {
    let n = name.strip_prefix("mcp__").map(|r| r.replacen("__", " · ", 1)).unwrap_or_else(|| name.to_string());
    n.chars().take(40).collect()
}

impl Log {
    fn step(&mut self, name: &str, input: &Value, at: u64) {
        self.a.steps.push(Step { tool: tool(name), target: target(input), at });
        if self.a.steps.len() > 12 {
            self.a.steps.remove(0);
        }
        self.a.count += 1;
        self.a.state = "working";
    }
    fn place(&mut self, dir: &str) {
        self.a.project = base(dir);
        self.a.dir = dir.chars().take(1000).collect();
    }
    /// Gemini CLI writes a whole message again whenever it changes
    fn gemini(&mut self, v: &Value, at: u64) {
        match v.get("type").and_then(Value::as_str) {
            Some("user") => self.a.state = "working",
            Some("gemini") => {
                if let Some(m) = v.get("model").and_then(Value::as_str) {
                    self.a.model = m.chars().take(40).collect();
                }
                if let Some(n) = v.pointer("/tokens/output").and_then(Value::as_u64) {
                    if self.said.insert(v.get("id").and_then(Value::as_str).unwrap_or("").to_string()) {
                        self.a.tokens += n;
                    }
                }
                let calls = v.get("toolCalls").and_then(Value::as_array).map(Vec::as_slice).unwrap_or(&[]);
                for c in calls {
                    if self.said.insert(format!("call {}", c.get("id").and_then(Value::as_str).unwrap_or(""))) {
                        self.step(c.get("name").and_then(Value::as_str).unwrap_or("?"), c.get("args").unwrap_or(&Value::Null), at);
                    }
                }
                let asks = calls.iter().any(|c| c.get("status").and_then(Value::as_str) == Some("awaiting_approval"));
                self.a.state = if asks || calls.is_empty() { "waiting" } else { "working" };
            }
            _ => {}
        }
    }
    fn qwen(&mut self, v: &Value, at: u64) {
        if let Some(c) = v.get("cwd").and_then(Value::as_str) {
            self.place(c);
        }
        match v.get("type").and_then(Value::as_str) {
            Some("user") | Some("tool_result") => self.a.state = "working",
            Some("assistant") => {
                if let Some(m) = v.get("model").and_then(Value::as_str) {
                    self.a.model = m.chars().take(40).collect();
                }
                self.a.tokens += v.pointer("/usageMetadata/candidatesTokenCount").and_then(Value::as_u64).unwrap_or(0);
                let mut used = false;
                for c in v.pointer("/message/parts").and_then(Value::as_array).into_iter().flatten().filter_map(|p| p.get("functionCall")) {
                    used = true;
                    self.step(c.get("name").and_then(Value::as_str).unwrap_or("?"), c.get("args").unwrap_or(&Value::Null), at);
                }
                if !used {
                    self.a.state = "waiting";
                }
            }
            _ => {}
        }
    }
    fn line(&mut self, v: &Value) {
        let at = v.get("timestamp").and_then(Value::as_str).and_then(stamp).unwrap_or(self.a.last);
        if at > 0 {
            self.a.last = self.a.last.max(at);
        }
        match self.a.kind {
            "gemini" => return self.gemini(v, at),
            "qwen" => return self.qwen(v, at),
            _ => {}
        }
        if self.a.kind == "claude" {
            if let Some(c) = v.get("cwd").and_then(Value::as_str) {
                self.place(c);
            }
            let Some(m) = v.get("message") else { return };
            match v.get("type").and_then(Value::as_str) {
                Some("assistant") => {
                    if let Some(x) = m.get("model").and_then(Value::as_str).filter(|x| !x.starts_with('<')) {
                        self.a.model = x.chars().take(40).collect();
                    }
                    // One answer is written in several lines that repeat its cost
                    let id = m.get("id").and_then(Value::as_str).unwrap_or("").to_string();
                    if id.is_empty() || self.said.insert(id) {
                        self.a.tokens += m.pointer("/usage/output_tokens").and_then(Value::as_u64).unwrap_or(0);
                    }
                    let mut used = false;
                    for c in m.get("content").and_then(Value::as_array).into_iter().flatten() {
                        if c.get("type").and_then(Value::as_str) == Some("tool_use") {
                            used = true;
                            self.step(c.get("name").and_then(Value::as_str).unwrap_or("?"), c.get("input").unwrap_or(&Value::Null), at);
                        }
                    }
                    if !used {
                        self.a.state = if m.get("stop_reason").and_then(Value::as_str) == Some("end_turn") { "waiting" } else { "working" };
                    }
                }
                Some("user") => self.a.state = "working",
                _ => {}
            }
            return;
        }
        let Some(p) = v.get("payload") else { return };
        if let Some(c) = p.get("cwd").and_then(Value::as_str) {
            self.place(c);
        }
        if let Some(m) = p.get("model").and_then(Value::as_str) {
            self.a.model = m.chars().take(40).collect();
        }
        match p.get("type").and_then(Value::as_str) {
            Some("function_call") => {
                let input = p.get("arguments").and_then(Value::as_str).and_then(|s| serde_json::from_str(s).ok()).unwrap_or(Value::Null);
                self.step(p.get("name").and_then(Value::as_str).unwrap_or("?"), &input, at);
            }
            Some("local_shell_call") => self.step("shell", p.get("action").unwrap_or(&Value::Null), at),
            Some("custom_tool_call") => self.step(p.get("name").and_then(Value::as_str).unwrap_or("?"), &Value::Null, at),
            Some("web_search_call") => self.step("web_search", &Value::Null, at),
            Some("task_started") => self.a.state = "working",
            Some("task_complete") | Some("turn_aborted") => self.a.state = "waiting",
            Some("token_count") => {
                if let Some(n) = p.pointer("/info/total_token_usage/output_tokens").and_then(Value::as_u64) {
                    self.a.tokens = n;
                }
            }
            _ => {}
        }
    }
    fn read(&mut self) {
        let Ok(mut f) = File::open(&self.path) else { return };
        let len = f.metadata().map(|m| m.len()).unwrap_or(0);
        if len < self.at {
            // Written anew
            self.at = 0;
            self.rest.clear();
        }
        if len == self.at {
            return;
        }
        let mut skip = false;
        if len - self.at > TAIL {
            self.at = len - TAIL;
            self.rest.clear();
            skip = true;
        }
        if f.seek(SeekFrom::Start(self.at)).is_err() {
            return;
        }
        let mut b = Vec::new();
        if f.take(TAIL + 1).read_to_end(&mut b).is_err() {
            return;
        }
        self.at += b.len() as u64;
        self.rest.extend_from_slice(&b);
        let Some(end) = self.rest.iter().rposition(|c| *c == b'\n') else { return };
        let done: Vec<u8> = self.rest.drain(..=end).collect();
        for (i, l) in done.split(|c| *c == b'\n').enumerate() {
            if (i == 0 && skip) || l.is_empty() {
                continue;
            }
            if let Ok(v) = serde_json::from_slice::<Value>(l) {
                self.line(&v);
            }
        }
    }
}
/// "2026-12-27T12:03:48.673Z" in milliseconds
fn stamp(s: &str) -> Option<u64> {
    let n = |a: usize, b: usize| s.get(a..b)?.parse::<i64>().ok();
    let (y, m, d, h, mi, se) = (n(0, 4)?, n(5, 7)?, n(8, 10)?, n(11, 13)?, n(14, 16)?, n(17, 19)?);
    let ms = s.get(20..23).and_then(|x| x.parse::<i64>().ok()).unwrap_or(0);
    let (y2, m2) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
    let era = y2.div_euclid(400);
    let yoe = y2 - era * 400;
    let days = era * 146_097 + yoe * 365 + yoe / 4 - yoe / 100 + (153 * m2 + 2) / 5 + d - 1 - 719_468;
    u64::try_from(((days * 24 + h) * 60 + mi) * 60_000 + se * 1000 + ms).ok()
}

impl Watcher {
    #[cfg(test)]
    fn at(home: &Path) -> Self {
        Self { roots: Some(home.into()), ..Default::default() }
    }
    fn look(&mut self) {
        let home = self.roots.clone().unwrap_or_else(super::pty::home);
        let mut found = Vec::new();
        for (kind, dir) in [("claude", ".claude/projects"), ("codex", ".codex/sessions"), ("gemini", ".gemini/tmp"), ("qwen", ".qwen/projects")] {
            let mut l = Vec::new();
            walk(&home.join(dir), 4, &mut l);
            found.extend(l.into_iter().filter(|p| !matches!(kind, "gemini" | "qwen") || p.components().any(|c| c.as_os_str() == "chats")).map(|p| (kind, p)));
        }
        for (kind, p) in found {
            if self.logs.contains_key(&p) {
                continue;
            }
            let stem = p.file_stem().map(|s| s.to_string_lossy().into_owned()).unwrap_or_default();
            let up = p.parent();
            let parent = up.filter(|d| d.file_name().is_some_and(|n| n == "subagents")).and_then(Path::parent).and_then(Path::file_name).map(|n| n.to_string_lossy().into_owned());
            let mut parent = parent;
            let mut dir = String::new();
            if kind == "gemini" {
                // tmp/<project>/chats/session-….jsonl, helpers in tmp/<project>/chats/<session>/….jsonl
                let own = up.is_some_and(|d| d.file_name().is_some_and(|n| n == "chats"));
                if !own {
                    parent = up.and_then(Path::file_name).map(|n| n.to_string_lossy().chars().take(8).collect());
                }
                dir = up.and_then(|d| if own { d.parent() } else { d.parent().and_then(Path::parent) }).and_then(|d| std::fs::read_to_string(d.join(".project_root")).ok()).map(|s| s.trim().to_string()).unwrap_or_default();
            }
            // The name of a Gemini session ends with the first eight letters of its id: helpers name their parent by it
            let stem = if kind == "gemini" && parent.is_none() { stem.rsplit('-').next().unwrap_or(&stem).to_string() } else { stem };
            let a = Agent { id: stem, kind, project: base(&dir), dir, model: String::new(), state: "idle", parent, steps: vec![], count: 0, tokens: 0, last: 0 };
            self.logs.insert(p.clone(), Log { path: p, at: 0, rest: vec![], a, said: Default::default() });
        }
    }
    pub fn take(&mut self) -> Vec<Agent> {
        // Looking for new logs walks through many folders; reading on in the known ones is cheap
        if self.looked.is_none_or(|t| t.elapsed() > Duration::from_secs(12)) {
            self.look();
            self.looked = Some(Instant::now());
        }
        let t = now();
        for l in self.logs.values_mut() {
            l.read();
        }
        self.logs.retain(|_, l| t.saturating_sub(l.a.last) < RECENT.as_millis() as u64);
        let mut v: Vec<Agent> = self
            .logs
            .values()
            // The questions that Orbitdeck itself passes on
            .filter(|l| l.a.project != ASK)
            .map(|l| {
                let mut a = l.a.clone();
                // A step may take long, but not for ever
                if a.state == "working" && t.saturating_sub(a.last) > 6 * 60_000 {
                    a.state = "idle";
                }
                a
            })
            .collect();
        v.sort_by(|a, b| b.last.cmp(&a.last));
        v.truncate(24);
        v
    }
}
fn walk(dir: &Path, depth: u32, out: &mut Vec<PathBuf>) {
    let Ok(l) = std::fs::read_dir(dir) else { return };
    for e in l.flatten() {
        let Ok(t) = e.file_type() else { continue };
        let p = e.path();
        if t.is_dir() {
            if depth > 0 {
                walk(&p, depth - 1, out);
            }
        } else if p.extension().is_some_and(|x| x == "jsonl") && e.metadata().and_then(|m| m.modified()).ok().and_then(|m| m.elapsed().ok()).is_none_or(|a| a < RECENT) {
            out.push(p);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn only_the_program_of_a_command_is_told() {
        for (c, p) in [("git push https://token@x", "git"), ("cd /secret/place && npm test", "npm"), ("PASSWORD=abc /usr/bin/curl -u me:pw x", "curl"), ("sudo rm -rf x", "rm"), ("echo hi | grep x", "echo"), ("$(cat key)", ""), ("", ""), ("timeout 30 node a.js", "node"), ("\"/Applications/My App/run\" x", "run"), ("KEY=\"my secret words\" curl x", "curl"), ("KEY='a b; c' git x", "git"), ("K=\"open", ""), ("X=$(cat key) y", ""), ("a\\ b c", "")] {
            assert_eq!(program(c), p, "{c}");
        }
    }
    #[test]
    fn time_stamps() {
        assert_eq!(stamp("1970-01-02T00:00:01.500Z"), Some(86_401_500));
        assert_eq!(stamp("2026-12-28T00:00:00.000Z"), Some(1_798_416_000_000));
        assert_eq!(stamp("nonsense"), None);
    }
    fn iso(ms: u64) -> String {
        let s = ms / 1000;
        let out = std::process::Command::new("date").args(if cfg!(target_os = "macos") { vec!["-u".into(), "-r".into(), s.to_string(), "+%Y-%m-%dT%H:%M:%S.000Z".into()] } else { vec!["-u".into(), "-d".into(), format!("@{s}"), "+%Y-%m-%dT%H:%M:%S.000Z".into()] }).output().unwrap();
        String::from_utf8(out.stdout).unwrap().trim().into()
    }
    #[test]
    fn follows_both_kinds_of_agents_and_tells_nothing_private() {
        let d = std::env::temp_dir().join(format!("orbitdeck-test-{}", std::process::id()));
        let (c, x) = (d.join(".claude/projects"), d.join(".codex/sessions/2026/12/28"));
        std::fs::create_dir_all(c.join("proj/s1/subagents")).unwrap();
        std::fs::create_dir_all(&x).unwrap();
        let t = iso(now());
        let one = c.join("proj/s1.jsonl");
        std::fs::write(&one, format!("{{\"type\":\"user\",\"timestamp\":\"{t}\",\"cwd\":\"/Users/me/games/pong\",\"message\":{{\"role\":\"user\",\"content\":\"my SECRET wish\"}}}}\n{{\"type\":\"assistant\",\"timestamp\":\"{t}\",\"message\":{{\"id\":\"m1\",\"model\":\"claude-x\",\"usage\":{{\"output_tokens\":70}},\"content\":[{{\"type\":\"text\",\"text\":\"SECRET\"}},{{\"type\":\"tool_use\",\"name\":\"Edit\",\"input\":{{\"file_path\":\"/Users/me/SECRET/pong/ball.ts\",\"old_string\":\"SECRET\"}}}}]}}}}\n")).unwrap();
        std::fs::write(c.join("proj/s1/subagents/agent-7.jsonl"), format!("{{\"type\":\"assistant\",\"timestamp\":\"{t}\",\"message\":{{\"id\":\"m9\",\"stop_reason\":\"end_turn\",\"content\":[{{\"type\":\"text\",\"text\":\"done\"}}]}}}}\n")).unwrap();
        std::fs::write(x.join("rollout-1.jsonl"), format!("{{\"timestamp\":\"{t}\",\"type\":\"turn_context\",\"payload\":{{\"cwd\":\"/w/shop\",\"model\":\"gpt-x\"}}}}\n{{\"timestamp\":\"{t}\",\"type\":\"response_item\",\"payload\":{{\"type\":\"function_call\",\"name\":\"shell\",\"arguments\":\"{{\\\"command\\\":[\\\"bash\\\",\\\"-lc\\\",\\\"cargo test SECRET\\\"]}}\"}}}}\n")).unwrap();
        let mut w = Watcher::at(&d);
        let v = w.take();
        assert_eq!(v.len(), 3);
        let a = v.iter().find(|a| a.id == "s1").unwrap();
        assert_eq!((a.project.as_str(), a.state, a.tokens, a.model.as_str()), ("pong", "working", 70, "claude-x"));
        assert_eq!((a.steps[0].tool.as_str(), a.steps[0].target.as_str()), ("Edit", "ball.ts"));
        let s = v.iter().find(|a| a.id == "agent-7").unwrap();
        assert_eq!((s.parent.as_deref(), s.state), (Some("s1"), "waiting"));
        let o = v.iter().find(|a| a.kind == "codex").unwrap();
        assert_eq!((o.project.as_str(), o.steps[0].target.as_str()), ("shop", "cargo"));
        assert!(!serde_json::to_string(&v).unwrap().contains("SECRET"));
        // Lines may arrive in pieces, and one answer names its cost several times
        let mut f = std::fs::OpenOptions::new().append(true).open(&one).unwrap();
        let l = format!("{{\"type\":\"assistant\",\"timestamp\":\"{t}\",\"message\":{{\"id\":\"m1\",\"usage\":{{\"output_tokens\":70}},\"content\":[{{\"type\":\"tool_use\",\"name\":\"mcp__docs__find\",\"input\":{{}}}}]}}}}\n");
        f.write_all(&l.as_bytes()[..40]).unwrap();
        assert_eq!(w.take().iter().find(|a| a.id == "s1").unwrap().count, 1);
        f.write_all(&l.as_bytes()[40..]).unwrap();
        let v = w.take();
        let a = v.iter().find(|a| a.id == "s1").unwrap();
        assert_eq!((a.count, a.tokens, a.steps[1].tool.as_str()), (2, 70, "docs · find"));
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn gemini_and_qwen_are_followed_too() {
        let d = std::env::temp_dir().join(format!("orbitdeck-more-{}", std::process::id()));
        let (g, q) = (d.join(".gemini/tmp/pong/chats"), d.join(".qwen/projects/-w-shop/chats"));
        std::fs::create_dir_all(g.join("abcd1234-long-id")).unwrap();
        std::fs::create_dir_all(&q).unwrap();
        std::fs::write(d.join(".gemini/tmp/pong/.project_root"), "/Users/me/pong\n").unwrap();
        let t = iso(now());
        let one = g.join("session-2026-12-28T10-00-abcd1234.jsonl");
        let call = |s: &str| format!("{{\"id\":\"m2\",\"timestamp\":\"{t}\",\"type\":\"gemini\",\"content\":\"SECRET\",\"model\":\"gemini-x\",\"tokens\":{{\"output\":9}},\"toolCalls\":[{{\"id\":\"c1\",\"name\":\"replace\",\"args\":{{\"file_path\":\"/Users/me/SECRET/ball.ts\",\"new_string\":\"SECRET\"}},\"status\":\"{s}\"}}]}}\n");
        std::fs::write(&one, format!("{{\"sessionId\":\"abcd1234-long-id\",\"kind\":\"main\"}}\n{{\"id\":\"m1\",\"timestamp\":\"{t}\",\"type\":\"user\",\"content\":\"SECRET\"}}\n{}", call("awaiting_approval"))).unwrap();
        std::fs::write(g.join("abcd1234-long-id/helper.jsonl"), format!("{{\"id\":\"h\",\"timestamp\":\"{t}\",\"type\":\"user\",\"content\":\"\"}}\n")).unwrap();
        std::fs::write(q.join("s9.jsonl"), format!("{{\"uuid\":\"u\",\"timestamp\":\"{t}\",\"type\":\"assistant\",\"cwd\":\"/w/shop\",\"model\":\"qwen-x\",\"usageMetadata\":{{\"candidatesTokenCount\":5}},\"message\":{{\"role\":\"model\",\"parts\":[{{\"text\":\"SECRET\"}},{{\"functionCall\":{{\"name\":\"run_shell_command\",\"args\":{{\"command\":\"npm test SECRET\"}}}}}}]}}}}\n")).unwrap();
        let mut w = Watcher::at(&d);
        let v = w.take();
        assert_eq!(v.len(), 3);
        let a = v.iter().find(|a| a.id == "abcd1234").unwrap();
        assert_eq!((a.kind, a.project.as_str(), a.state, a.count, a.tokens), ("gemini", "pong", "waiting", 1, 9));
        assert_eq!((a.steps[0].tool.as_str(), a.steps[0].target.as_str()), ("replace", "ball.ts"));
        assert_eq!(v.iter().find(|a| a.id == "helper").unwrap().parent.as_deref(), Some("abcd1234"));
        let b = v.iter().find(|a| a.kind == "qwen").unwrap();
        assert_eq!((b.project.as_str(), b.state, b.steps[0].target.as_str(), b.tokens), ("shop", "working", "npm", 5));
        assert!(!serde_json::to_string(&v).unwrap().contains("SECRET"));
        // The same message once more, with a new state: no second step
        std::fs::OpenOptions::new().append(true).open(&one).unwrap().write_all(call("success").as_bytes()).unwrap();
        let v = w.take();
        let a = v.iter().find(|a| a.id == "abcd1234").unwrap();
        assert_eq!((a.state, a.count, a.tokens), ("working", 1, 9));
        std::fs::remove_dir_all(&d).unwrap();
    }
    #[test]
    fn tools_without_a_log_are_known_by_their_process() {
        let c = |s: &str| s.split(' ').map(String::from).collect::<Vec<_>>();
        for (n, l, k) in [("opencode", "opencode", Some("opencode")), ("node", "/usr/bin/node /x/lib/node_modules/@github/copilot/index.js --x", Some("copilot")), ("python3.12", "/v/bin/python3.12 /v/bin/aider --model x", Some("aider")), ("node", "node --no-warnings /h/.local/share/cursor-agent/versions/1/index.js", Some("cursor")), ("node", "node /home/goose/app/server.js", None), ("vim", "vim aider", None), ("node", "node", None)] {
            assert_eq!(known(n, &c(l)), k, "{l}");
        }
    }
    #[test]
    #[ignore]
    fn on_this_computer() {
        let mut w = Watcher::default();
        let t = Instant::now();
        let v = w.take();
        eprintln!("{} agents, first look {:?}", v.len(), t.elapsed());
        let t = Instant::now();
        w.take();
        eprintln!("again {:?}", t.elapsed());
        for a in v {
            eprintln!("{} {} {} sub={} steps={} tokens={} last={}", a.kind, a.state, a.model, a.parent.is_some(), a.count, a.tokens, a.steps.last().map(|s| s.tool.as_str()).unwrap_or("-"));
        }
    }
}
