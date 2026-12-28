//! The way for AI tools into the running Orbitdeck: `orbitdeck mcp` speaks the Model Context Protocol on its standard input and output,
//! and passes the calls on to the window. They can look and speak, but they can neither type into a shell nor end a program.
use serde_json::{json, Value};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::PathBuf;
use std::time::Duration;

const MOST: u64 = 100_000;
fn card() -> PathBuf {
    std::env::var_os("ORBITDECK_HOME").map(PathBuf::from).unwrap_or_else(|| crate::pty::home().join(".orbitdeck")).join("link.json")
}
fn secret() -> Option<String> {
    let mut b = [0u8; 24];
    #[cfg(unix)]
    std::fs::File::open("/dev/urandom").ok()?.read_exact(&mut b).ok()?;
    #[cfg(not(unix))]
    {
        use std::hash::{BuildHasher, Hasher};
        for c in b.chunks_mut(8) {
            // Each of these is seeded by the system's own source of chance
            c.copy_from_slice(&std::collections::hash_map::RandomState::new().build_hasher().finish().to_le_bytes());
        }
    }
    Some(b.iter().map(|x| format!("{x:02x}")).collect())
}
/// Listens on this computer only, and answers only who knows the word in a file that only this person can read
pub fn listen(answer: impl Fn(&str, &Value) -> Result<Value, String> + Send + Sync + 'static) -> Option<()> {
    let l = TcpListener::bind("127.0.0.1:0").ok()?;
    let (word, p) = (secret()?, card());
    std::fs::create_dir_all(p.parent()?).ok()?;
    let _ = std::fs::remove_file(&p);
    let mut o = std::fs::OpenOptions::new();
    o.write(true).create_new(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        o.mode(0o600);
    }
    o.open(&p).ok()?.write_all(json!({"port": l.local_addr().ok()?.port(), "word": word}).to_string().as_bytes()).ok()?;
    let answer = std::sync::Arc::new(answer);
    std::thread::spawn(move || {
        for s in l.incoming().flatten() {
            let (word, answer) = (word.clone(), answer.clone());
            std::thread::spawn(move || {
                let _ = s.set_read_timeout(Some(Duration::from_secs(5)));
                let mut line = String::new();
                if BufReader::new((&s).take(MOST)).read_line(&mut line).is_err() {
                    return;
                }
                let v: Value = serde_json::from_str(&line).unwrap_or_default();
                let r = if v["word"].as_str() == Some(&word) { answer(v["do"].as_str().unwrap_or(""), &v["a"]) } else { Err("not allowed".into()) };
                let _ = (&s).write_all(match r { Ok(v) => json!({"v": v}), Err(e) => json!({"error": e}) }.to_string().as_bytes());
            });
        }
    });
    Some(())
}
fn call(what: &str, a: &Value) -> Result<Value, String> {
    const OFF: &str = "Orbitdeck is not open. Ask the person to open it, then try again.";
    let c: Value = std::fs::read(card()).ok().and_then(|b| serde_json::from_slice(&b).ok()).ok_or(OFF)?;
    let mut s = TcpStream::connect(("127.0.0.1", c["port"].as_u64().unwrap_or(0) as u16)).map_err(|_| OFF)?;
    let _ = s.set_read_timeout(Some(Duration::from_secs(10)));
    s.write_all(format!("{}\n", json!({"word": c["word"], "do": what, "a": a})).as_bytes()).map_err(|_| OFF)?;
    let mut b = String::new();
    s.read_to_string(&mut b).map_err(|e| e.to_string())?;
    let v: Value = serde_json::from_str(&b).map_err(|_| OFF)?;
    if let Some(e) = v["error"].as_str() { Err(e.into()) } else { Ok(v["v"].clone()) }
}
fn tools() -> Value {
    json!([
        {"name": "computer_status", "description": "How this computer is doing: processor, memory, temperature, network, battery, the programs that use the most, and unusual events of the last 30 minutes (a program became busy, grew, started or ended). Use it to answer why the computer is slow, hot or loud.", "inputSchema": {"type": "object", "properties": {}}, "annotations": {"readOnlyHint": true}},
        {"name": "agents_status", "description": "Which AI coding agents work on this computer right now: tool, project, state and last step of each. Useful to avoid working on the same thing twice.", "inputSchema": {"type": "object", "properties": {}}, "annotations": {"readOnlyHint": true}},
        {"name": "tell_person", "description": "Show a short message on the person's Orbitdeck screen, for example when a long task is finished. With urgent it stays until it is read and may sound.", "inputSchema": {"type": "object", "properties": {"text": {"type": "string", "description": "One or two plain sentences"}, "from": {"type": "string", "description": "Who speaks, for example the project"}, "urgent": {"type": "boolean"}}, "required": ["text"]}},
        {"name": "point_at_app", "description": "Mark a running program in the picture of the computer with a short note, for example the one that uses most memory. Names as in computer_status.", "inputSchema": {"type": "object", "properties": {"app": {"type": "string"}, "note": {"type": "string"}}, "required": ["app"]}},
        {"name": "change_view", "description": "Change what the person sees: the world (stars, abyss, city), the colours (perihelion, glacier, phosphor, redshift), or a moment of the last 30 minutes to look back at (minutes_ago, 0 is now).", "inputSchema": {"type": "object", "properties": {"world": {"type": "string", "enum": ["stars", "abyss", "city"]}, "theme": {"type": "string", "enum": ["perihelion", "glacier", "phosphor", "redshift"]}, "minutes_ago": {"type": "number", "minimum": 0, "maximum": 30}}}}
    ])
}
fn reply(m: &Value) -> Option<Value> {
    let id = m.get("id").filter(|i| !i.is_null())?.clone();
    let ok = |r: Value| Some(json!({"jsonrpc": "2.0", "id": id, "result": r}));
    match m["method"].as_str().unwrap_or("") {
        "initialize" => {
            let v = m.pointer("/params/protocolVersion").and_then(Value::as_str).filter(|v| ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"].contains(v)).unwrap_or("2025-06-18");
            ok(json!({"protocolVersion": v, "capabilities": {"tools": {}}, "serverInfo": {"name": "orbitdeck", "version": env!("CARGO_PKG_VERSION")}, "instructions": "Orbitdeck shows the person their computer as a living picture. You can see how the computer is doing, point at programs and leave messages. You cannot type into their terminals or end programs."}))
        }
        "ping" => ok(json!({})),
        "tools/list" => ok(json!({"tools": tools()})),
        "tools/call" => {
            let name = m.pointer("/params/name").and_then(Value::as_str).unwrap_or("");
            if !tools().as_array().unwrap().iter().any(|t| t["name"] == name) {
                return Some(json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32602, "message": format!("Unknown tool: {name}")}}));
            }
            let (text, bad) = match call(name, m.pointer("/params/arguments").unwrap_or(&Value::Null)) {
                Ok(Value::String(s)) => (s, false),
                Ok(v) => (v.to_string(), false),
                Err(e) => (e, true),
            };
            ok(json!({"content": [{"type": "text", "text": text}], "isError": bad}))
        }
        _ => Some(json!({"jsonrpc": "2.0", "id": id, "error": {"code": -32601, "message": "Method not found"}})),
    }
}
/// Runs until the other side closes
pub fn serve() {
    let (i, mut o) = (std::io::stdin().lock(), std::io::stdout().lock());
    for l in i.lines() {
        let Ok(l) = l else { break };
        if l.trim().is_empty() {
            continue;
        }
        let r = match serde_json::from_str::<Value>(&l) {
            Ok(m) => reply(&m),
            Err(_) => Some(json!({"jsonrpc": "2.0", "id": null, "error": {"code": -32700, "message": "Parse error"}})),
        };
        if let Some(r) = r {
            if writeln!(o, "{r}").and_then(|_| o.flush()).is_err() {
                break;
            }
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ai_tools_reach_the_window_and_strangers_do_not() {
        let d = std::env::temp_dir().join(format!("orbitdeck-link-{}", std::process::id()));
        std::env::set_var("ORBITDECK_HOME", &d);
        let say = |m: &str, p: Value| reply(&json!({"jsonrpc": "2.0", "id": 1, "method": m, "params": p})).unwrap();
        assert!(say("tools/call", json!({"name": "computer_status"}))["result"]["isError"] == true);
        listen(|w, a| if w == "tell_person" { Ok(json!(format!("shown: {}", a["text"].as_str().unwrap()))) } else { Err("no".into()) }).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            assert_eq!(std::fs::metadata(card()).unwrap().permissions().mode() & 0o777, 0o600);
        }
        assert_eq!(say("initialize", json!({"protocolVersion": "2025-06-18"}))["result"]["serverInfo"]["name"], "orbitdeck");
        assert_eq!(say("tools/list", json!({}))["result"]["tools"].as_array().unwrap().len(), 5);
        assert_eq!(say("tools/call", json!({"name": "tell_person", "arguments": {"text": "好了"}}))["result"]["content"][0]["text"], "shown: 好了");
        assert_eq!(say("tools/call", json!({"name": "rm"}))["error"]["code"], -32602);
        assert!(reply(&json!({"jsonrpc": "2.0", "method": "notifications/initialized"})).is_none());
        // Somebody who only guesses the door
        let port = serde_json::from_slice::<Value>(&std::fs::read(card()).unwrap()).unwrap()["port"].as_u64().unwrap() as u16;
        let mut s = TcpStream::connect(("127.0.0.1", port)).unwrap();
        s.write_all(b"{\"word\":\"\",\"do\":\"tell_person\",\"a\":{\"text\":\"x\"}}\n").unwrap();
        let mut b = String::new();
        s.read_to_string(&mut b).unwrap();
        assert!(b.contains("not allowed"));
        std::fs::remove_dir_all(&d).unwrap();
    }
}
