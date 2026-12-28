//! Shells in pseudo terminals. Output waits when the window cannot keep up, so that a flood of text never freezes it.
use portable_pty::{native_pty_system, Child, CommandBuilder, MasterPty, PtySize};
use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex};

/// Bytes that may be on their way to the window at the same time
const AHEAD: usize = 1_500_000;

struct Flow {
    waiting: Mutex<(usize, bool)>,
    moved: Condvar,
}
struct Shell {
    master: Box<dyn MasterPty + Send>,
    writer: Arc<Mutex<Box<dyn Write + Send>>>,
    child: Arc<Mutex<Box<dyn Child + Send + Sync>>>,
    flow: Arc<Flow>,
    pid: Option<u32>,
    want: PtySize,
}
#[derive(Default)]
pub struct Shells {
    next: Mutex<u32>,
    all: Arc<Mutex<HashMap<u32, Shell>>>,
}
#[derive(serde::Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Open {
    pub cols: u16,
    pub rows: u16,
    pub cwd: Option<String>,
    pub shell: Option<String>,
}
#[derive(serde::Serialize)]
pub struct Info {
    /// What runs in the foreground, e.g. "zsh" or "node"
    pub name: String,
    pub cwd: String,
    /// The folder of what runs in it now
    pub at: String,
    /// Something other than the shell itself is running
    pub busy: bool,
}
pub enum Said {
    Data(Vec<u8>),
    Over(i32),
}

fn size(cols: u16, rows: u16) -> PtySize {
    PtySize { rows: rows.clamp(2, 1000), cols: cols.clamp(2, 2000), pixel_width: 0, pixel_height: 0 }
}
pub fn home() -> PathBuf {
    std::env::var_os(if cfg!(windows) { "USERPROFILE" } else { "HOME" }).map(PathBuf::from).unwrap_or_else(|| PathBuf::from("/"))
}
pub fn default_shell() -> String {
    if cfg!(windows) {
        return "powershell.exe".into();
    }
    std::env::var("SHELL").ok().filter(|s| std::path::Path::new(s).exists()).unwrap_or_else(|| if cfg!(target_os = "macos") { "/bin/zsh".into() } else { "/bin/sh".into() })
}

impl Shells {
    pub fn open(&self, o: Open, say: impl Fn(Said) -> bool + Send + 'static) -> Result<u32, String> {
        let pair = native_pty_system().openpty(size(o.cols, o.rows)).map_err(|e| e.to_string())?;
        let shell = o.shell.filter(|s| !s.trim().is_empty()).unwrap_or_else(default_shell);
        let mut cmd = CommandBuilder::new(&shell);
        if !cfg!(windows) {
            // A login shell reads the user's settings, as in other terminals
            cmd.arg("-l");
        }
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("TERM_PROGRAM", "Orbitdeck");
        cmd.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
        // Programs started from the Dock know no language, and then accents and Chinese come out broken
        if !cfg!(windows) && ["LC_ALL", "LC_CTYPE", "LANG"].iter().all(|k| std::env::var(k).map(|v| v.is_empty()).unwrap_or(true)) {
            cmd.env("LANG", "en_US.UTF-8");
        }
        let cwd = o.cwd.map(PathBuf::from).filter(|p| p.is_dir()).unwrap_or_else(home);
        cmd.cwd(cwd);
        let child = pair.slave.spawn_command(cmd).map_err(|e| format!("{shell}: {e}"))?;
        drop(pair.slave);
        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let id = {
            let mut n = self.next.lock().unwrap();
            *n += 1;
            *n
        };
        let flow = Arc::new(Flow { waiting: Mutex::new((0, false)), moved: Condvar::new() });
        let pid = child.process_id();
        let child = Arc::new(Mutex::new(child));
        self.all.lock().unwrap().insert(id, Shell { master: pair.master, writer: Arc::new(Mutex::new(writer)), child: child.clone(), flow: flow.clone(), pid, want: size(o.cols, o.rows) });
        std::thread::spawn(move || {
            let mut buf = vec![0u8; 65_536];
            loop {
                let n = match reader.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => n,
                };
                {
                    let mut w = flow.waiting.lock().unwrap();
                    while w.0 > AHEAD && !w.1 {
                        w = flow.moved.wait(w).unwrap();
                    }
                    if w.1 {
                        break;
                    }
                    w.0 += n;
                }
                if !say(Said::Data(buf[..n].to_vec())) {
                    break;
                }
            }
            let code = child.lock().unwrap().wait().map(|s| s.exit_code() as i32).unwrap_or(-1);
            say(Said::Over(code));
        });
        Ok(id)
    }
    pub fn write(&self, id: u32, data: &[u8]) -> Result<(), String> {
        let w = self.all.lock().unwrap().get(&id).map(|s| s.writer.clone()).ok_or("This shell is closed.")?;
        let mut w = w.lock().unwrap();
        w.write_all(data).and_then(|_| w.flush()).map_err(|e| e.to_string())
    }
    /// The window has drawn this many bytes
    pub fn drawn(&self, id: u32, n: usize) {
        if let Some(s) = self.all.lock().unwrap().get(&id) {
            let mut w = s.flow.waiting.lock().unwrap();
            w.0 = w.0.saturating_sub(n);
            s.flow.moved.notify_all();
        }
    }
    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        let want = size(cols, rows);
        {
            let mut all = self.all.lock().unwrap();
            let s = all.get_mut(&id).ok_or("This shell is closed.")?;
            s.want = want;
            s.master.resize(want).map_err(|e| e.to_string())?;
        }
        // The old bash of macOS reads the size and writes it back when it shows its prompt. If that happens
        // at the same moment, the old size returns: so look again a little later.
        let all = self.all.clone();
        std::thread::spawn(move || {
            for ms in [60, 400] {
                std::thread::sleep(std::time::Duration::from_millis(ms));
                let all = all.lock().unwrap();
                let Some(s) = all.get(&id) else { return };
                if s.master.get_size().is_ok_and(|n| (n.cols, n.rows) != (s.want.cols, s.want.rows)) {
                    let _ = s.master.resize(s.want);
                }
            }
        });
        Ok(())
    }
    pub fn close(&self, id: u32) {
        let Some(s) = self.all.lock().unwrap().remove(&id) else { return };
        s.flow.waiting.lock().unwrap().1 = true;
        s.flow.moved.notify_all();
        #[cfg(unix)]
        if let Some(p) = s.pid {
            // Like closing a window: everything in the session is told to hang up
            unsafe extern "C" {
                fn kill(pid: i32, sig: i32) -> i32;
            }
            unsafe { kill(-(p as i32), 1) };
        }
        #[cfg(not(unix))]
        {
            let _ = s.pid;
        }
        if let Ok(mut c) = s.child.try_lock() {
            let _ = c.kill();
        };
    }
    pub fn close_all(&self) {
        let ids: Vec<u32> = self.all.lock().unwrap().keys().copied().collect();
        for id in ids {
            self.close(id);
        }
    }
    pub fn info(&self, id: u32) -> Option<Info> {
        use sysinfo::{Pid, ProcessRefreshKind, ProcessesToUpdate, UpdateKind};
        let (shell, front) = {
            let all = self.all.lock().unwrap();
            let s = all.get(&id)?;
            #[cfg(unix)]
            let front = s.master.process_group_leader().map(|p| p as u32);
            #[cfg(not(unix))]
            let front: Option<u32> = None;
            (s.pid?, front)
        };
        let mut sys = sysinfo::System::new().ok()?;
        let look = ProcessRefreshKind::nothing().with_cwd(UpdateKind::Always).with_exe(UpdateKind::Always);
        // Windows does not tell what is in front in a console: there it is the youngest program that the shell has started
        let front = if cfg!(windows) {
            sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing());
            let child = |of: u32| sys.processes().iter().filter(|(_, p)| p.parent() == Some(Pid::from_u32(of)) && !p.name().eq_ignore_ascii_case("conhost.exe")).max_by_key(|(_, p)| p.start_time()).map(|(i, _)| i.as_u32());
            child(shell).or(Some(shell))
        } else {
            front
        };
        let pid = Pid::from_u32(front.unwrap_or(shell));
        sys.refresh_processes_specifics(ProcessesToUpdate::Some(&[pid, Pid::from_u32(shell)]), true, look);
        let p = sys.process(pid).or_else(|| sys.process(Pid::from_u32(shell)))?;
        let name = p.name().to_string_lossy().trim_start_matches('-').trim_end_matches(".exe").to_string();
        let dir = |p: &sysinfo::Process| p.cwd().map(|c| c.to_string_lossy().into_owned()).unwrap_or_default();
        Some(Info { name, cwd: sys.process(Pid::from_u32(shell)).map(dir).unwrap_or_default(), at: dir(p), busy: front.is_some_and(|f| f != shell) })
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::sync::mpsc::channel;
    use std::time::Duration;

    fn until(rx: &std::sync::mpsc::Receiver<Said>, shells: &Shells, id: u32, needle: &str) -> String {
        let mut all = String::new();
        while let Ok(s) = rx.recv_timeout(Duration::from_secs(10)) {
            if let Said::Data(d) = s {
                shells.drawn(id, d.len());
                if all.len() > 8_000 {
                    all = all.chars().skip(all.chars().count() - 2000).collect();
                }
                all.push_str(&String::from_utf8_lossy(&d));
                if all.contains(needle) {
                    return all;
                }
            }
        }
        panic!("“{needle}” did not come: {all}");
    }
    fn open(shells: &Shells) -> (u32, std::sync::mpsc::Receiver<Said>) {
        let (tx, rx) = channel();
        let id = shells.open(Open { cols: 80, rows: 24, cwd: Some("/tmp".into()), shell: Some("/bin/sh".into()) }, move |s| tx.send(s).is_ok()).unwrap();
        (id, rx)
    }
    #[test]
    fn talks_knows_its_size_and_ends() {
        let shells = Shells::default();
        let (id, rx) = open(&shells);
        shells.write(id, b"echo a$((40+2))b; echo $TERM $COLORTERM\n").unwrap();
        assert!(until(&rx, &shells, id, "a42b\r\nxterm-256color truecolor").contains("a42b"));
        shells.resize(id, 101, 33).unwrap();
        std::thread::sleep(Duration::from_millis(700));
        shells.write(id, b"stty size\n").unwrap();
        until(&rx, &shells, id, "33 101");
        shells.write(id, "echo 中文é\n".as_bytes()).unwrap();
        until(&rx, &shells, id, "中文é");
        assert!(shells.info(id).unwrap().cwd.ends_with("/tmp"));
        shells.write(id, b"exit 3\n").unwrap();
        loop {
            if let Said::Over(c) = rx.recv_timeout(Duration::from_secs(10)).unwrap() {
                assert_eq!(c, 3);
                break;
            }
        }
    }
    #[test]
    fn a_flood_waits_for_the_window() {
        let shells = Shells::default();
        let (id, rx) = open(&shells);
        shells.write(id, b"yes flood | head -c 20000000; echo do''ne\n").unwrap();
        std::thread::sleep(Duration::from_millis(900));
        let mut n = 0;
        while let Ok(Said::Data(d)) = rx.try_recv() {
            n += d.len();
        }
        assert!(n > 1_000_000 && n < AHEAD + 200_000, "{n} bytes were sent ahead");
        shells.drawn(id, n);
        until(&rx, &shells, id, "done");
    }
    #[test]
    fn closing_ends_what_runs_inside() {
        let shells = Shells::default();
        let (id, rx) = open(&shells);
        shells.write(id, b"echo pid:$$:; exec sleep 300\n").unwrap();
        let s = until(&rx, &shells, id, "pid:");
        std::thread::sleep(Duration::from_millis(300));
        let _ = s;
        let pid = shells.all.lock().unwrap()[&id].pid.unwrap();
        shells.close(id);
        std::thread::sleep(Duration::from_millis(600));
        let out = std::process::Command::new("ps").args(["-o", "stat=", "-p", &pid.to_string()]).output().unwrap();
        let st = String::from_utf8_lossy(&out.stdout);
        assert!(st.trim().is_empty() || st.contains('Z'), "still there: {st}");
    }
}
