//! For development only, never part of the app: lets a browser on this computer show the real shells and numbers.
//! cargo run --example bridge -- <port> <token>
use orbitdeck_lib::{ask, deck::Deck, pty};
use serde_json::{json, Value};
use std::net::TcpListener;
use std::sync::{mpsc, Arc};
use std::time::Duration;
use tungstenite::{accept_hdr, handshake::server::{Request, Response}, Message};

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let (port, token) = (a[1].clone(), a[2].clone());
    assert!(token.len() >= 16, "the token must be long");
    let l = TcpListener::bind(format!("127.0.0.1:{port}")).unwrap();
    println!("bridge on {port}");
    for s in l.incoming().flatten() {
        let token = token.clone();
        std::thread::spawn(move || {
            let read = s.try_clone().unwrap();
            let Ok(mut ws) = accept_hdr(s, |r: &Request, x: Response| if r.uri().query() == Some(&token) { Ok(x) } else { Err(Response::builder().status(403).body(None).unwrap()) }) else { return };
            read.set_read_timeout(Some(Duration::from_millis(4))).unwrap();
            let deck = Arc::new(Deck::default());
            let shells = &deck.shells;
            let (tx, rx) = mpsc::channel::<Message>();
            let t = tx.clone();
            deck.clone().run(move |e, v| t.send(Message::text(json!({"on":e,"v":v}).to_string())).is_ok());
            loop {
                match ws.read() {
                    Ok(Message::Text(m)) => {
                        let v: Value = serde_json::from_str(&m).unwrap_or_default();
                        let (n, a) = (v["n"].clone(), &v["a"]);
                        let id = a["id"].as_u64().unwrap_or(0) as u32;
                        let r = match v["do"].as_str().unwrap_or("") {
                            "shell_open" => {
                                let (t, key) = (tx.clone(), a["key"].as_u64().unwrap_or(0) as u32);
                                let o: pty::Open = serde_json::from_value(a["options"].clone()).unwrap_or_default();
                                shells.open(o, move |s| match s {
                                    pty::Said::Data(d) => { let mut b = key.to_le_bytes().to_vec(); b.extend(d); t.send(Message::binary(b)).is_ok() }
                                    pty::Said::Over(c) => t.send(Message::text(json!({"on":"over","key":key,"v":c}).to_string())).is_ok(),
                                }).map(|i| json!(i))
                            }
                            "shell_write" => shells.write(id, a["data"].as_str().unwrap_or("").as_bytes()).map(|_| Value::Null),
                            "shell_drawn" => { shells.drawn(id, a["bytes"].as_u64().unwrap_or(0) as usize); Ok(Value::Null) }
                            "shell_resize" => shells.resize(id, a["cols"].as_u64().unwrap_or(80) as u16, a["rows"].as_u64().unwrap_or(24) as u16).map(|_| Value::Null),
                            "shell_close" => { shells.close(id); Ok(Value::Null) }
                            "shell_info" => Ok(json!(shells.info(id))),
                            "history" => Ok(deck.history()),
                            "moment" => Ok(deck.moment(a["at"].as_u64().unwrap_or(0))),
                            "ask_tools" => Ok(json!(ask::tools())),
                            "ask_stop" => { deck.asker.stop(); Ok(Value::Null) }
                            "ask" => {
                                let (d, t, a, n) = (deck.clone(), tx.clone(), a.clone(), n.clone());
                                std::thread::spawn(move || {
                                    let r = d.ask(a["tool"].as_str().unwrap_or(""), a["question"].as_str().unwrap_or(""), a["chinese"] == true, |s| { let _ = t.send(Message::text(json!({"on":"piece","key":a["key"],"v":s}).to_string())); });
                                    let _ = t.send(Message::text(match r { Ok(()) => json!({"n":n,"v":null}), Err(e) => json!({"n":n,"error":e}) }.to_string()));
                                });
                                continue;
                            }
                            _ => Ok(Value::Null),
                        };
                        let _ = tx.send(Message::text(match r { Ok(v) => json!({"n":n,"v":v}), Err(e) => json!({"n":n,"error":e}) }.to_string()));
                    }
                    Ok(Message::Close(_)) => break,
                    Ok(_) => {}
                    Err(tungstenite::Error::Io(e)) if matches!(e.kind(), std::io::ErrorKind::WouldBlock | std::io::ErrorKind::TimedOut) => {}
                    Err(_) => break,
                }
                while let Ok(m) = rx.try_recv() {
                    if ws.write(m).is_err() { shells.close_all(); return; }
                }
                let _ = ws.flush();
            }
            shells.close_all();
        });
    }
}
