export interface Host { name: string; user: string; os: string; cpu: string; cores: number }
export interface App { id: string; name: string; cpu: number; mem: number; procs: number; age: number; system: boolean; /** Stands beside the name instead of the load */ tag?: string }
export interface Stats { cpu: number; cores: number[]; memUsed: number; memTotal: number; swapUsed: number; swapTotal: number; down: number; up: number; read: number; write: number; disks: { name: string; used: number; total: number }[]; battery: { charge: number; charging: boolean } | null; temp: number | null; uptime: number; procs: number; apps: App[] }
export interface Step { tool: string; target: string; at: number }
export interface Agent { id: string; kind: string; project: string; dir: string; model: string; state: 'working' | 'waiting' | 'idle' | 'present'; parent: string | null; steps: Step[]; count: number; tokens: number; last: number }
export interface ShellInfo { name: string; cwd: string; at: string; busy: boolean }
export interface Event { at: number; kind: 'busy' | 'grew' | 'started' | 'ended'; app: string; amount: number }
export interface History { strip: [number, number, number][]; events: Event[] }
/** What an AI tool asks the window to show */
export type Hail = { do: 'tell'; text: string; from: string; urgent: boolean } | { do: 'point'; app: string; note: string } | { do: 'view'; world: string | null; theme: string | null; ago: number | null };
/** Where the shells and numbers come from: the app, the development bridge, or an invented computer */
export interface Source {
  kind: 'app' | 'bridge' | 'demo';
  on(e: 'host', f: (v: Host) => void): void;
  on(e: 'stats', f: (v: Stats) => void): void;
  on(e: 'agents', f: (v: Agent[]) => void): void;
  on(e: 'hail', f: (v: Hail) => void): void;
  on(e: 'command', f: (v: string) => void): void;
  open(o: { cols: number; rows: number; cwd?: string; shell?: string }, data: (b: Uint8Array) => void, over: (code: number) => void): Promise<number>;
  write(id: number, data: string): void;
  drawn(id: number, bytes: number): void;
  resize(id: number, cols: number, rows: number): void;
  close(id: number): void;
  info(id: number): Promise<ShellInfo | null>;
  pace(ms: number, agents: boolean): void;
  history(): Promise<History>;
  moment(at: number): Promise<{ at: number; stats: Stats } | null>;
  tools(): Promise<{ id: string; name: string }[]>;
  ask(tool: string, question: string, chinese: boolean, piece: (s: string) => void): Promise<void>;
  stop(): void;
  path(): Promise<string>;
  browse(url: string): void;
  leave(): void;
}
