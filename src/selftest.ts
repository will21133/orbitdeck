// Runs inside the finished program when ORBITDECK_SELFTEST names a file: does the shell answer, are there numbers, is something drawn?
import { invoke } from '@tauri-apps/api/core';
import { WORLDS, type StarSystem } from './system.ts';
import type { Tabs } from './terminal.ts';
import type { Agent, Stats } from './types.ts';

const nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function run(space: StarSystem, tabs: Tabs, now: () => { stats: Stats | null; crew: Agent[] }) {
  const out: Record<string, unknown> = {};
  let picture: number[] = [];
  try {
    const until = async (f: () => boolean, s: number) => { const t = performance.now(); while (!f()) { if (performance.now() - t > s * 1000) return -1; await nap(20); } return Math.round(performance.now() - t); };
    const text = () => { const b = tabs.current?.buffer.active; return b ? Array.from({ length: b.length }, (_, i) => b.getLine(i)?.translateToString(true) ?? '').join('\n') : ''; };
    out.prompt = await until(() => text().trim().length > 0, 15);
    tabs.current!.input(/Win/.test(navigator.platform) ? 'echo "orbit-$(40+2)"\r' : 'echo orbit-$((40+2))\r', true);
    // PowerShell alone needs 35 to 45 seconds for its start on GitHub's Windows machines with ARM
    out.shell = await until(() => text().includes('orbit-42'), 90);
    out.numbers = await until(() => !!now().stats?.apps.length, 10);
    const worlds: Record<string, unknown> = {};
    for (const w of WORLDS) {
      space.world = w;
      await nap(700);
      const f = space.frames, t = performance.now();
      await nap(4300);
      worlds[w] = { fps: Math.round(((space.frames - f) / (performance.now() - t)) * 10_000) / 10, cost: Math.round(space.cost * 100) / 100 };
    }
    space.world = 'stars';
    out.worlds = worlds;
    const h = await invoke<{ strip: unknown[] }>('history');
    out.blackbox = h.strip.length;
    out.visible = document.visibilityState;
    out.size = [innerWidth, innerHeight, devicePixelRatio];
    const s = now().stats;
    out.stats = s && { cpu: s.cpu, cores: s.cores.length, mem: s.memUsed / s.memTotal, procs: s.procs, apps: s.apps.length, disks: s.disks.length };
    out.agents = now().crew.length;
    const shot = await space.photo();
    picture = Array.from(shot);
    if (out.shell === -1) out.said = text().trimEnd().slice(-500);
    out.ok = [out.prompt, out.shell, out.numbers].every((x) => (x as number) >= 0) && h.strip.length > 2;
  } catch (e) {
    out.error = String((e as Error)?.stack ?? e);
    out.ok = false;
  }
  await invoke('report', { text: JSON.stringify(out), picture });
}
