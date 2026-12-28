//! What the computer is doing. Nothing here leaves the computer or asks the internet.
use serde::Serialize;
use std::collections::HashMap;
use std::time::Instant;
use sysinfo::{Components, Disks, Networks, Pid, ProcessRefreshKind, ProcessesToUpdate, System, UpdateKind};

#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Host {
    pub name: String,
    pub user: String,
    pub os: String,
    pub cpu: String,
    pub cores: usize,
}
#[derive(Serialize, Clone, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct App {
    pub id: String,
    pub name: String,
    /// Part of the whole processor, 0 to 100
    pub cpu: f32,
    pub mem: u64,
    pub procs: u32,
    /// Seconds since its first process started
    pub age: u64,
    pub system: bool,
}
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Disk {
    pub name: String,
    pub used: u64,
    pub total: u64,
}
#[derive(Serialize, Clone, Default)]
pub struct Battery {
    pub charge: f32,
    pub charging: bool,
}
#[derive(Serialize, Clone, Default)]
#[serde(rename_all = "camelCase")]
pub struct Stats {
    pub cpu: f32,
    pub cores: Vec<f32>,
    pub mem_used: u64,
    pub mem_total: u64,
    pub swap_used: u64,
    pub swap_total: u64,
    /// Bytes per second
    pub down: u64,
    pub up: u64,
    pub read: u64,
    pub write: u64,
    pub disks: Vec<Disk>,
    pub battery: Option<Battery>,
    pub temp: Option<f32>,
    pub uptime: u64,
    pub procs: usize,
    pub apps: Vec<App>,
    /// AI tools that are known by their process only
    #[serde(skip)]
    pub present: Vec<crate::agents::Agent>,
}

pub struct Sampler {
    sys: System,
    // Some systems do not tell some of these; the rest works all the same
    nets: Option<Networks>,
    disks: Option<Disks>,
    parts: Option<Components>,
    battery: Option<starship_battery::Manager>,
    at: Instant,
    turn: u32,
    last: Stats,
}

/// Which program a process belongs to: helpers count for the app they come with
pub fn program(exe: &str, name: &str) -> (String, bool) {
    let p = exe.replace('\\', "/");
    if let Some(i) = p.find(".app/") {
        let n = p[..i].rsplit('/').next().unwrap_or(name);
        // Small parts of the system are apps as well, but nobody opened them
        let system = p.starts_with("/System/Library/") || p.starts_with("/usr/");
        return if system { ("macOS".into(), true) } else { (n.to_string(), false) };
    }
    if cfg!(target_os = "macos") && (p.is_empty() || ["/System/", "/usr/libexec/", "/usr/sbin/", "/sbin/", "/Library/Apple/"].iter().any(|s| p.starts_with(s))) {
        return ("macOS".into(), true);
    }
    if cfg!(windows) && (p.is_empty() || p.to_lowercase().contains(":/windows/")) {
        return ("Windows".into(), true);
    }
    if cfg!(target_os = "linux") && part_of_linux(&p) {
        return ("Linux".into(), true);
    }
    let file = p.rsplit('/').next().filter(|s| !s.is_empty()).unwrap_or(name);
    (file.trim_end_matches(".exe").to_string(), false)
}
/// On Linux many programs live in /usr/lib as well, Firefox for one: only the desktop and the services count as the system
fn part_of_linux(p: &str) -> bool {
    const PARTS: [&str; 22] = ["systemd", "polkit", "policykit", "gvfs", "at-spi", "gnome-", "gsd-", "xorg", "xwayland", "dbus", "bluetooth", "udisks", "upower", "accountsservice", "packagekit", "networkmanager", "modemmanager", "kf5", "kf6", "xfce4", "ibus", "evolution-data-server"];
    let l = p.to_lowercase();
    p.is_empty() || p.starts_with("/usr/libexec/") || p.starts_with("/usr/sbin/") || p.starts_with("/sbin/") || p.starts_with("/lib/systemd") || (p.starts_with("/usr/lib") && l.split('/').skip(3).any(|d| PARTS.iter().any(|x| d.starts_with(x)))) || ["gnome-shell", "plasmashell", "kwin_wayland", "kwin_x11", "xorg", "xwayland", "pipewire", "wireplumber", "dbus-daemon", "dbus-broker"].contains(&l.rsplit('/').next().unwrap_or(""))
}
/// Loops and tunnels carry the same bytes a second time
fn counts(net: &str) -> bool {
    !["lo", "utun", "bridge", "awdl", "llw", "docker", "veth", "tun", "tap", "gif", "stf", "ap", "vmnet", "br-", "anpi"].iter().any(|p| net.starts_with(p)) && !net.to_lowercase().contains("loopback")
}

impl Sampler {
    pub fn new() -> Result<Self, String> {
        let mut sys = System::new().map_err(|e| e.to_string())?;
        sys.refresh_cpu_all();
        sys.refresh_memory();
        Ok(Self { sys, nets: Networks::new_with_refreshed_list().ok(), disks: Disks::new_with_refreshed_list().ok(), parts: Components::new_with_refreshed_list().ok(), battery: starship_battery::Manager::new().ok(), at: Instant::now(), turn: 0, last: Stats::default() })
    }
}
impl Sampler {
    pub fn host(&mut self) -> Host {
        self.sys.refresh_cpu_all();
        Host {
            name: System::host_name().unwrap_or_default(),
            user: std::env::var("USER").or_else(|_| std::env::var("USERNAME")).unwrap_or_default(),
            os: System::long_os_version().unwrap_or_default(),
            cpu: self.sys.cpus().first().map(|c| c.brand().trim().to_string()).unwrap_or_default(),
            cores: self.sys.cpus().len(),
        }
    }
    pub fn take(&mut self) -> Stats {
        let s = self.at.elapsed().as_secs_f64().max(0.2);
        self.at = Instant::now();
        self.sys.refresh_cpu_usage();
        self.sys.refresh_memory();
        if let Some(n) = &mut self.nets {
            n.refresh(true);
        }
        let mut l = std::mem::take(&mut self.last);
        l.cores = self.sys.cpus().iter().map(|c| c.usage().clamp(0.0, 100.0)).collect();
        l.cpu = self.sys.global_cpu_usage().clamp(0.0, 100.0);
        l.mem_used = self.sys.used_memory();
        l.mem_total = self.sys.total_memory();
        l.swap_used = self.sys.used_swap();
        l.swap_total = self.sys.total_swap();
        let (d, u) = self.nets.iter().flat_map(|n| n.iter()).filter(|(n, _)| counts(&n.to_string_lossy())).fold((0, 0), |(d, u), (_, x)| (d + x.received(), u + x.transmitted()));
        l.down = (d as f64 / s) as u64;
        l.up = (u as f64 / s) as u64;
        l.uptime = System::uptime().unwrap_or(0);
        // Processes cost the most: every second time is enough
        if self.turn % 2 == 0 {
            self.apps(&mut l, if self.turn == 0 { s } else { s * 2.0 });
        }
        if self.turn % 15 == 0 {
            self.slow(&mut l);
        }
        self.turn += 1;
        self.last = l.clone();
        l
    }
    fn apps(&mut self, l: &mut Stats, s: f64) {
        self.sys.refresh_processes_specifics(ProcessesToUpdate::All, true, ProcessRefreshKind::nothing().with_cpu().with_memory().with_disk_usage().with_exe(UpdateKind::OnlyIfNotSet).with_cmd(UpdateKind::OnlyIfNotSet).without_tasks());
        let cores = self.sys.cpus().len().max(1) as f32;
        let mut m: HashMap<String, App> = HashMap::new();
        let (mut r, mut w) = (0, 0);
        for p in self.sys.processes().values() {
            let exe = p.exe().map(|e| e.to_string_lossy().into_owned()).unwrap_or_default();
            let (name, system) = program(&exe, &p.name().to_string_lossy());
            let a = m.entry(name.clone()).or_insert_with(|| App { id: name.clone(), name, system, ..Default::default() });
            a.cpu += p.cpu_usage() / cores;
            a.mem += p.memory();
            a.procs += 1;
            a.age = a.age.max(p.run_time());
            let d = p.disk_usage();
            r += d.read_bytes;
            w += d.written_bytes;
        }
        self.tools(l);
        l.read = (r as f64 / s) as u64;
        l.write = (w as f64 / s) as u64;
        l.procs = self.sys.processes().len();
        let mut v: Vec<App> = m.into_values().collect();
        v.sort_by(|a, b| b.mem.cmp(&a.mem));
        // The busiest may be small
        let mut keep: Vec<App> = v.iter().take(28).cloned().collect();
        for a in v.iter().skip(28).filter(|a| a.cpu > 1.5).take(12) {
            keep.push(a.clone());
        }
        l.apps = keep;
    }
    fn tools(&mut self, l: &mut Stats) {
        let mut v: Vec<(&'static str, Pid, f32, u64)> = Vec::new();
        for (id, p) in self.sys.processes() {
            let cmd: Vec<String> = p.cmd().iter().take(6).map(|c| c.to_string_lossy().into_owned()).collect();
            let Some(k) = crate::agents::known(&p.name().to_string_lossy(), &cmd) else { continue };
            // A tool that starts itself again is still one tool
            if p.run_time() < 3 || p.parent().and_then(|q| self.sys.process(q)).is_some_and(|q| crate::agents::known(&q.name().to_string_lossy(), &q.cmd().iter().take(6).map(|c| c.to_string_lossy().into_owned()).collect::<Vec<_>>()) == Some(k)) {
                continue;
            }
            let own: f32 = self.sys.processes().values().filter(|q| q.parent() == Some(*id)).map(|q| q.cpu_usage()).sum::<f32>() + p.cpu_usage();
            v.push((k, *id, own, p.run_time()));
        }
        let ids: Vec<Pid> = v.iter().map(|x| x.1).collect();
        if !ids.is_empty() {
            self.sys.refresh_processes_specifics(ProcessesToUpdate::Some(&ids), false, ProcessRefreshKind::nothing().with_cwd(UpdateKind::Always));
        }
        l.present = v.into_iter().take(12).map(|(k, id, cpu, age)| crate::agents::present(k, id.as_u32(), &self.sys.process(id).and_then(|p| p.cwd()).map(|c| c.to_string_lossy().into_owned()).unwrap_or_default(), cpu, age)).collect();
    }
    fn slow(&mut self, l: &mut Stats) {
        if let Some(d) = &mut self.disks {
            d.refresh(true);
        }
        if let Some(p) = &mut self.parts {
            p.refresh(true);
        }
        let mut seen = std::collections::HashSet::new();
        l.disks = self
            .disks
            .iter()
            .flat_map(|d| d.iter())
            .filter(|d| {
                let m = d.mount_point().to_string_lossy().into_owned();
                // Mounted installers are read-only: they are no drives of this computer
                !(d.is_read_only() && d.mount_point().as_os_str() != "/") && d.total_space() > 1_000_000_000 && !m.starts_with("/System/Volumes/") && !m.starts_with("/private/") && !m.starts_with("/snap") && !m.starts_with("/boot") && seen.insert((d.total_space(), d.available_space()))
            })
            .map(|d| Disk { name: if d.mount_point().as_os_str() == "/" { "System".into() } else { d.mount_point().file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_else(|| d.mount_point().to_string_lossy().into_owned()) }, used: d.total_space() - d.available_space(), total: d.total_space() })
            .take(4)
            .collect();
        let t: Vec<f32> = self.parts.iter().flat_map(|p| p.iter()).filter(|c| { let n = c.label().to_lowercase(); n.contains("cpu") || n.contains("tdie") || n.contains("core") || n.contains("package") || n.contains("soc") }).filter_map(|c| c.temperature()).filter(|t| *t > 5.0 && *t < 130.0).collect();
        l.temp = if t.is_empty() { None } else { Some(t.iter().cloned().fold(0.0, f32::max)) };
        l.battery = self.battery.as_ref().and_then(|m| m.batteries().ok()).and_then(|mut b| b.next()).and_then(|b| b.ok()).map(|b| Battery { charge: b.state_of_charge().value * 100.0, charging: matches!(b.state(), starship_battery::State::Charging | starship_battery::State::Full) });
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn linux_programs_are_not_the_system() {
        for (p, system) in [("/usr/lib/firefox/firefox", false), ("/snap/firefox/5/usr/lib/firefox/firefox", false), ("/usr/lib/libreoffice/program/soffice.bin", false), ("/opt/google/chrome/chrome", false), ("/usr/lib/systemd/systemd", true), ("/usr/libexec/gsd-color", true), ("/usr/lib/x86_64-linux-gnu/xfce4/panel/wrapper", true), ("/usr/bin/gnome-shell", true), ("", true)] {
            assert_eq!(part_of_linux(p), system, "{p}");
        }
    }
    #[test]
    fn helpers_belong_to_their_app() {
        assert_eq!(program("/Applications/Google Chrome.app/Contents/Frameworks/X.framework/Helpers/Google Chrome Helper.app/Contents/MacOS/Google Chrome Helper", "h"), ("Google Chrome".into(), false));
        assert_eq!(program("/Users/a/.nvm/versions/node/v22/bin/node", "node"), ("node".into(), false));
        #[cfg(target_os = "macos")]
        {
            assert_eq!(program("/System/Library/CoreServices/Dock.app/Contents/MacOS/Dock", "Dock"), ("macOS".into(), true));
            assert_eq!(program("", "kernel_task"), ("macOS".into(), true));
        }
    }
    #[test]
    fn numbers_make_sense() {
        let mut s = Sampler::new().unwrap();
        s.take();
        std::thread::sleep(std::time::Duration::from_millis(700));
        s.take();
        let t = Instant::now();
        let x = s.take();
        eprintln!("sample {:?}, {} processes, {} programs", t.elapsed(), x.procs, x.apps.len());
        assert!(x.mem_total > 500_000_000 && x.mem_used <= x.mem_total);
        assert!(!x.cores.is_empty() && x.cores.iter().all(|c| (0.0..=100.0).contains(c)));
        assert!(x.procs > 5 && !x.apps.is_empty() && !x.disks.is_empty());
        assert!(x.apps.iter().map(|a| a.cpu).sum::<f32>() < 130.0);
    }
}
