//! Passes a question on to an AI tool that the person has installed and signed in to. It gets no tools and leaves no session behind.
use crate::{agents::ASK, pty};
use serde::Serialize;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

#[derive(Serialize, Clone, Debug)]
pub struct Tool {
    pub id: &'static str,
    pub name: String,
    #[serde(skip)]
    path: PathBuf,
}
/// A program started from the Finder does not know the PATH of the person's shell
fn path() -> &'static str {
    static P: OnceLock<String> = OnceLock::new();
    P.get_or_init(|| {
        if let Ok(p) = std::env::var("ORBITDECK_PATH") {
            return p;
        }
        let own = std::env::var("PATH").unwrap_or_default();
        if cfg!(windows) {
            return own;
        }
        let Ok(mut c) = Command::new(pty::default_shell()).args(["-lic", "/usr/bin/env"]).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn() else { return own };
        let mut out = c.stdout.take().unwrap();
        let (tx, rx) = std::sync::mpsc::channel();
        std::thread::spawn(move || {
            let mut b = Vec::new();
            let _ = out.read_to_end(&mut b);
            let _ = tx.send(b);
        });
        let b = rx.recv_timeout(Duration::from_secs(8)).unwrap_or_default();
        let _ = c.kill();
        let _ = c.wait();
        String::from_utf8_lossy(&b).lines().rev().find_map(|l| l.strip_prefix("PATH=").map(str::to_string)).unwrap_or(own)
    })
}
fn which(name: &str) -> Option<PathBuf> {
    let ends: &[&str] = if cfg!(windows) { &[".exe", ".cmd"] } else { &[""] };
    std::env::split_paths(path()).flat_map(|d| ends.iter().map(move |e| d.join(format!("{name}{e}")))).find(|p| p.is_file())
}
fn command(t: &PathBuf) -> Command {
    let mut c = Command::new(t);
    c.env("PATH", path());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    c
}
pub fn tools() -> Vec<Tool> {
    [("claude", "Claude"), ("codex", "Codex"), ("gemini", "Gemini"), ("ollama", "Ollama")].iter().filter_map(|(id, n)| which(id).map(|path| Tool { id, name: n.to_string(), path })).collect()
}
#[derive(Default, Clone)]
pub struct Asker {
    now: Arc<Mutex<Option<Child>>>,
}
impl Asker {
    pub fn stop(&self) {
        if let Some(mut c) = self.now.lock().unwrap().take() {
            let _ = c.kill();
            let _ = c.wait();
        }
    }
    /// Calls `say` with pieces of the answer, and returns when it is complete
    pub fn ask(&self, id: &str, question: &str, say: impl Fn(&str)) -> Result<(), String> {
        self.stop();
        let t = tools().into_iter().find(|t| t.id == id).ok_or("not installed")?;
        let mut c = command(&t.path);
        match id {
            "claude" => c.args(["-p", "--no-session-persistence", "--strict-mcp-config", "--model", "haiku", "--output-format", "text", "--tools", ""]),
            "codex" => c.args(["exec", "--ephemeral", "--skip-git-repo-check", "--sandbox", "read-only", "--color", "never", "-"]),
            "gemini" => c.args(["-p", "Answer the question above."]),
            "ollama" => {
                let l = command(&t.path).arg("list").stdin(Stdio::null()).output().map_err(|e| e.to_string())?;
                let m = String::from_utf8_lossy(&l.stdout).lines().skip(1).filter_map(|l| l.split_whitespace().next()).find(|m| !m.contains("embed")).map(str::to_string).ok_or("Ollama has no model yet")?;
                c.args(["run", &m, "--hidethinking"])
            }
            _ => return Err("unknown".into()),
        };
        let dir = std::env::temp_dir().join(ASK);
        std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
        let mut p = c.current_dir(dir).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().map_err(|e| e.to_string())?;
        let (mut i, mut o, mut e) = (p.stdin.take().unwrap(), p.stdout.take().unwrap(), p.stderr.take().unwrap());
        *self.now.lock().unwrap() = Some(p);
        let q = question.to_string();
        std::thread::spawn(move || i.write_all(q.as_bytes()));
        let err = std::thread::spawn(move || {
            let mut b = Vec::new();
            let _ = e.read_to_end(&mut b);
            String::from_utf8_lossy(&b).into_owned()
        });
        // It must end, whatever happens to the tool
        let (n, over) = (self.now.clone(), Arc::new(std::sync::atomic::AtomicBool::new(false)));
        let done = over.clone();
        std::thread::spawn(move || {
            let t = Instant::now();
            while t.elapsed() < Duration::from_secs(180) {
                if done.load(std::sync::atomic::Ordering::Relaxed) {
                    return;
                }
                std::thread::sleep(Duration::from_millis(200));
            }
            if let Some(c) = n.lock().unwrap().as_mut() {
                let _ = c.kill();
            }
        });
        let (mut b, mut keep, mut told) = ([0u8; 4096], Vec::new(), String::new());
        while let Ok(n) = o.read(&mut b) {
            if n == 0 {
                break;
            }
            keep.extend_from_slice(&b[..n]);
            // A letter may be cut in two
            let ok = match std::str::from_utf8(&keep) { Ok(_) => keep.len(), Err(e) => e.valid_up_to() };
            let s = String::from_utf8_lossy(&keep[..ok]).into_owned();
            keep.drain(..ok);
            told.push_str(&s);
            say(&s);
        }
        over.store(true, std::sync::atomic::Ordering::Relaxed);
        let code = self.now.lock().unwrap().take().and_then(|mut c| c.wait().ok());
        let err = err.join().unwrap_or_default();
        match code {
            None => Err("stopped".into()),
            Some(c) if c.success() && !told.trim().is_empty() => Ok(()),
            // Some tools tell what is wrong where the answer would be
            _ => {
                let last = |s: &str| s.lines().rev().find(|l| !l.trim().is_empty()).map(|l| l.trim().chars().take(300).collect::<String>());
                Err(last(&told).or(last(&err)).unwrap_or_else(|| "no answer".into()))
            }
        }
    }
}
#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;
    #[test]
    fn answers_arrive_in_pieces_and_failures_are_explained() {
        let d = std::env::temp_dir().join(format!("orbitdeck-ask-test-{}", std::process::id()));
        std::fs::create_dir_all(&d).unwrap();
        let tool = |body: &str| {
            let p = d.join("claude");
            std::fs::write(&p, format!("#!/bin/sh\n{body}\n")).unwrap();
            std::fs::set_permissions(&p, std::fs::Permissions::from_mode(0o755)).unwrap();
        };
        std::env::set_var("ORBITDECK_PATH", format!("{}:/usr/bin:/bin", d.display()));
        let a = Asker::default();
        // Linux does not start a file that somebody still has open for writing, and the other tests start programs
        // at the same time, which inherit it for a moment
        fn ask(a: &Asker, q: &str, say: impl Fn(&str)) -> Result<(), String> {
            loop {
                match a.ask("claude", q, &say) {
                    Err(e) if e.contains("Text file busy") => std::thread::sleep(Duration::from_millis(20)),
                    r => return r,
                }
            }
        }
        let got = Mutex::new(String::new());
        // The question comes in on the standard input; a Chinese letter is cut in two
        tool("read q; printf 'You asked: %s \\344\\270' \"$q\"; sleep 0.2; printf '\\255'; pwd | grep -q orbitdeck-ask && printf ' here'");
        ask(&a, "why?\n", |s| got.lock().unwrap().push_str(s)).unwrap();
        assert_eq!(*got.lock().unwrap(), "You asked: why? 中 here");
        tool("echo 'Not logged in'; exit 1");
        assert_eq!(ask(&a, "x", |_| {}), Err("Not logged in".into()));
        tool("echo broken >&2; exit 2");
        assert_eq!(ask(&a, "x", |_| {}), Err("broken".into()));
        tool("exec sleep 30");
        let (b, t) = (a.clone(), Instant::now());
        std::thread::spawn(move || { std::thread::sleep(Duration::from_millis(400)); b.stop() });
        assert_eq!(ask(&a, "x", |_| {}), Err("stopped".into()));
        assert!(t.elapsed() < Duration::from_secs(5));
        assert!(a.ask("nobody", "x", |_| {}).is_err());
        std::fs::remove_dir_all(&d).unwrap();
    }
}
