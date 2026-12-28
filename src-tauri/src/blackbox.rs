//! The black box: the last half hour of the computer, in memory only. It answers "what was that just now?".
use crate::stats::{App, Stats};
use serde::Serialize;
use std::collections::{HashMap, VecDeque};

const KEEP: u64 = 30 * 60_000;
#[derive(Serialize, Clone, Debug, PartialEq)]
pub struct Event {
    pub at: u64,
    /// busy, grew, started, ended
    pub kind: &'static str,
    pub app: String,
    /// Percent of the processor, or bytes
    pub amount: f64,
}
#[derive(Default)]
pub struct BlackBox {
    v: VecDeque<(u64, Stats)>,
    events: Vec<Event>,
    seen: HashMap<(String, &'static str), u64>,
}
impl BlackBox {
    pub fn push(&mut self, at: u64, s: &Stats) {
        if self.v.back().is_some_and(|b| at < b.0 + 1800) {
            return;
        }
        self.notice(at, s);
        let mut s = s.clone();
        s.present.clear();
        s.apps.sort_by(|a, b| (b.mem as f64 / 3e8 + b.cpu as f64).total_cmp(&(a.mem as f64 / 3e8 + a.cpu as f64)));
        s.apps.truncate(18);
        self.v.push_back((at, s));
        while self.v.front().is_some_and(|f| at - f.0 > KEEP) {
            self.v.pop_front();
        }
        self.events.retain(|e| at - e.at <= KEEP);
    }
    fn tell(&mut self, at: u64, kind: &'static str, app: &str, amount: f64, pause: u64) {
        let k = (app.to_string(), kind);
        if self.seen.get(&k).is_none_or(|t| at - t > pause) {
            self.events.push(Event { at, kind, app: app.into(), amount });
        }
        // As long as it lasts it is the same event
        self.seen.insert(k, at);
    }
    fn notice(&mut self, at: u64, s: &Stats) {
        if self.v.len() < 3 {
            return;
        }
        let near: Vec<&Stats> = self.v.iter().rev().take(5).map(|x| &x.1).collect();
        let find = |l: &Stats, id: &str| l.apps.iter().find(|a| a.id == id).cloned();
        let mut news: Vec<(&'static str, String, f64, u64)> = vec![];
        for a in &s.apps {
            let before = near.iter().filter_map(|l| find(l, &a.id)).map(|x| x.cpu).sum::<f32>() / near.len() as f32;
            if a.cpu > 20.0 && a.cpu > before + 12.0 || a.cpu > 20.0 && self.seen.get(&(a.id.clone(), "busy")).is_some_and(|t| at - t < 20_000) {
                news.push(("busy", a.name.clone(), a.cpu as f64, 60_000));
            }
            // Compared with five minutes ago, or with its first sight since then
            let old = self.v.iter().filter(|x| at - x.0 <= 300_000).find_map(|x| x.1.apps.iter().find(|b| b.id == a.id)).map(|x| x.mem);
            let limit = (s.mem_total / 25).max(500_000_000);
            if let Some(m) = old.filter(|m| a.mem > m + limit) {
                news.push(("grew", a.name.clone(), (a.mem - m) as f64, 300_000));
            }
            if !a.system && a.age < 12 && a.mem > 120_000_000 && find(near[0], &a.id).is_none() {
                news.push(("started", a.name.clone(), a.mem as f64, 30_000));
            }
        }
        let gone: Vec<App> = near[0].apps.iter().filter(|a| !a.system && a.mem > s.mem_total / 50 && find(s, &a.id).is_none()).cloned().collect();
        for a in gone {
            news.push(("ended", a.name, a.mem as f64, 30_000));
        }
        for (k, a, n, p) in news {
            self.tell(at, k, &a, n, p);
        }
    }
    /// Time, processor, memory in percent, network: for the strip
    pub fn strip(&self) -> Vec<(u64, u8, u8)> {
        self.v.iter().map(|(t, s)| (*t, s.cpu as u8, (s.mem_used as f64 / s.mem_total.max(1) as f64 * 100.0) as u8)).collect()
    }
    pub fn events(&self) -> Vec<Event> {
        self.events.clone()
    }
    pub fn moment(&self, at: u64) -> Option<(u64, Stats)> {
        let i = self.v.partition_point(|x| x.0 < at);
        [i.checked_sub(1), Some(i)].into_iter().flatten().filter_map(|i| self.v.get(i)).min_by_key(|x| x.0.abs_diff(at)).cloned()
    }
    /// What an AI is told when it is asked about this computer: numbers and names of programs
    pub fn summary(&self) -> serde_json::Value {
        let Some((at, s)) = self.v.back() else { return serde_json::json!({}) };
        let gb = |b: u64| (b as f64 / 1_073_741_824.0 * 100.0).round() / 100.0;
        let r = |f: f32| (f as f64 * 10.0).round() / 10.0;
        let first = &self.v[0];
        let n = self.v.len() as f32;
        let apps: Vec<_> = s
            .apps
            .iter()
            .map(|a| {
                let l: Vec<f32> = self.v.iter().map(|x| x.1.apps.iter().find(|b| b.id == a.id).map(|b| b.cpu).unwrap_or(0.0)).collect();
                serde_json::json!({"app": a.name, "cpu_percent_now": r(a.cpu), "cpu_average": r(l.iter().sum::<f32>() / n), "cpu_highest": r(l.iter().cloned().fold(0.0, f32::max)), "memory_gb": gb(a.mem), "processes": a.procs, "running_minutes": a.age / 60})
            })
            .collect();
        serde_json::json!({
            "minutes_recorded": (at - first.0) / 60_000,
            "now": {"cpu_percent": r(s.cpu), "memory_used_gb": gb(s.mem_used), "memory_total_gb": gb(s.mem_total), "swap_used_gb": gb(s.swap_used), "temperature_celsius": s.temp, "download_bytes_per_second": s.down, "upload_bytes_per_second": s.up, "disk_read_bytes_per_second": s.read, "disk_write_bytes_per_second": s.write, "battery_percent": s.battery.as_ref().map(|b| b.charge.round()), "charging": s.battery.as_ref().map(|b| b.charging), "uptime_hours": s.uptime / 3600, "drives": s.disks.iter().map(|d| serde_json::json!({"free_gb": gb(d.total - d.used), "total_gb": gb(d.total)})).collect::<Vec<_>>()},
            "cpu_every_minute": self.v.iter().rev().step_by(30).map(|x| x.1.cpu.round()).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>(),
            "apps": apps,
            "events": self.events.iter().rev().take(20).map(|e| serde_json::json!({"minutes_ago": (at - e.at) / 60_000, "what": e.kind, "app": e.app, "amount": if e.kind == "busy" { format!("{:.0}% cpu", e.amount) } else { format!("{:.1} GB", e.amount / 1_073_741_824.0) }})).collect::<Vec<_>>()
        })
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn at(l: &[(&str, f32, u64, u64)]) -> Stats {
        Stats { cpu: 30.0, mem_total: 16_000_000_000, mem_used: 8_000_000_000, apps: l.iter().map(|(n, c, m, age)| App { id: n.to_string(), name: n.to_string(), cpu: *c, mem: *m, age: *age, procs: 1, system: false }).collect(), ..Default::default() }
    }
    #[test]
    fn remembers_half_an_hour_and_what_was_unusual() {
        let mut b = BlackBox::default();
        let mut t = 1_000_000;
        for i in 0..1200u64 {
            t += 2000;
            let busy = (600..640).contains(&i);
            let mut l = vec![("editor", if busy { 60.0 } else { 2.0 }, 1_000_000_000, 9000), ("quiet", 0.1, 400_000_000, 9000)];
            if (800..1000).contains(&i) {
                l.push(("game", 3.0, 900_000_000 + (i - 800).min(100) * 20_000_000, (i - 800) * 2));
            }
            b.push(t, &at(&l));
        }
        assert!(b.strip().len() <= 901 && b.strip().len() > 880);
        let e: Vec<(&str, &str)> = b.events().iter().map(|e| (e.kind, e.app.as_str())).map(|(k, a)| (k, if a == "game" { "game" } else { "editor" })).collect();
        assert_eq!(e, [("busy", "editor"), ("started", "game"), ("grew", "game"), ("ended", "game")]);
        let (q, s) = b.moment(1_000_000 + 2000 * 621 - 700).unwrap();
        assert_eq!((q, s.apps[0].cpu), (1_000_000 + 2000 * 621, 60.0));
        assert!(b.moment(5).is_some() && BlackBox::default().moment(5).is_none());
        let j = b.summary().to_string();
        assert!(j.contains("\"cpu_highest\":60.0") && j.contains("ended"), "{j}");
        // Too quick after the last one: not kept
        let n = b.strip().len();
        b.push(t + 500, &at(&[]));
        assert_eq!(b.strip().len(), n);
    }
}
