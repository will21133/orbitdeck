#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
use orbitdeck_lib::{ask, deck::Deck, link, pty, stats};
use serde_json::Value;
use std::sync::Arc;
use tauri::ipc::{Channel, InvokeResponseBody};
#[cfg(target_os = "macos")]
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem, Submenu};
use tauri::{AppHandle, Emitter, Manager, RunEvent, State, WebviewUrl, WebviewWindowBuilder};

type Bridge = Arc<Deck>;

#[tauri::command]
fn shell_open(deck: State<Bridge>, options: pty::Open, output: Channel<InvokeResponseBody>, over: Channel<i32>) -> Result<u32, String> {
    deck.shells.open(options, move |s| match s {
        pty::Said::Data(d) => output.send(InvokeResponseBody::Raw(d)).is_ok(),
        pty::Said::Over(c) => over.send(c).is_ok(),
    })
}
#[tauri::command]
fn shell_write(deck: State<Bridge>, id: u32, data: String) -> Result<(), String> {
    deck.shells.write(id, data.as_bytes())
}
#[tauri::command]
fn shell_drawn(deck: State<Bridge>, id: u32, bytes: usize) {
    deck.shells.drawn(id, bytes);
}
#[tauri::command]
fn shell_resize(deck: State<Bridge>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    deck.shells.resize(id, cols, rows)
}
#[tauri::command]
fn shell_close(deck: State<Bridge>, id: u32) {
    deck.shells.close(id);
}
#[tauri::command]
async fn shell_info(app: AppHandle, id: u32) -> Option<pty::Info> {
    app.state::<Bridge>().shells.info(id)
}
#[tauri::command]
fn host(deck: State<Bridge>) -> stats::Host {
    deck.host()
}
#[tauri::command]
fn last_stats(deck: State<Bridge>) -> Option<stats::Stats> {
    deck.last()
}
#[tauri::command]
fn pace(deck: State<Bridge>, ms: u64, agents: bool) {
    deck.pace(ms, agents);
}
#[tauri::command]
fn history(deck: State<Bridge>) -> Value {
    deck.history()
}
#[tauri::command]
fn moment(deck: State<Bridge>, at: u64) -> Value {
    deck.moment(at)
}
#[tauri::command(async)]
fn ask_tools() -> Vec<ask::Tool> {
    ask::tools()
}
#[tauri::command(async)]
fn ask(app: AppHandle, tool: String, question: String, chinese: bool, output: Channel<String>) -> Result<(), String> {
    app.state::<Bridge>().ask(&tool, &question, chinese, |s| {
        let _ = output.send(s.to_string());
    })
}
#[tauri::command]
fn ask_stop(deck: State<Bridge>) {
    deck.asker.stop();
}
/// Where this program is, for the line that adds it to an AI tool
#[tauri::command]
fn own_path() -> String {
    // An AppImage is unpacked anew each time: its file is what stays
    std::env::var("APPIMAGE").ok().or_else(|| std::env::current_exe().ok().map(|p| p.to_string_lossy().into_owned())).unwrap_or_default()
}

#[cfg(target_os = "macos")]
fn zh() -> bool {
    std::env::var("LANG").is_ok_and(|l| l.starts_with("zh")) || apple_language().is_some_and(|l| l.starts_with("zh"))
}
#[cfg(target_os = "macos")]
fn apple_language() -> Option<String> {
    let o = std::process::Command::new("/usr/bin/defaults").args(["read", "-g", "AppleLanguages"]).output().ok()?;
    String::from_utf8(o.stdout).ok()?.lines().nth(1).map(|l| l.trim().trim_matches(['"', ',', ' ']).to_string())
}

#[cfg(target_os = "macos")]
fn menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let zh = zh();
    let t = |en: &'static str, z: &'static str| if zh { z } else { en };
    let i = |id: &str, text: &str, key: &str| MenuItem::with_id(app, id, text, true, Some(key));
    let sep = || PredefinedMenuItem::separator(app);
    let main = Submenu::with_items(app, "Orbitdeck", true, &[&PredefinedMenuItem::about(app, Some(t("About Orbitdeck", "关于 Orbitdeck")), None)?, &sep()?, &i("settings", t("Settings…", "设置…"), "CmdOrCtrl+,")?, &sep()?, &PredefinedMenuItem::hide(app, Some(t("Hide Orbitdeck", "隐藏 Orbitdeck")))?, &PredefinedMenuItem::hide_others(app, Some(t("Hide Others", "隐藏其他")))?, &sep()?, &i("quit", t("Quit Orbitdeck", "退出 Orbitdeck"), "CmdOrCtrl+Q")?])?;
    let shell = Submenu::with_items(app, t("Shell", "终端"), true, &[&i("new", t("New Tab", "新标签页"), "CmdOrCtrl+T")?, &i("close", t("Close Tab", "关闭标签页"), "CmdOrCtrl+W")?, &sep()?, &i("next", t("Next Tab", "下一个标签页"), "CmdOrCtrl+Shift+]")?, &i("previous", t("Previous Tab", "上一个标签页"), "CmdOrCtrl+Shift+[")?, &sep()?, &i("clear", t("Clear", "清屏"), "CmdOrCtrl+K")?])?;
    let edit = Submenu::with_items(app, t("Edit", "编辑"), true, &[&PredefinedMenuItem::copy(app, Some(t("Copy", "拷贝")))?, &PredefinedMenuItem::paste(app, Some(t("Paste", "粘贴")))?, &PredefinedMenuItem::select_all(app, Some(t("Select All", "全选")))?])?;
    let view = Submenu::with_items(app, t("View", "显示"), true, &[&i("mode", t("Large System / Large Terminal", "星图为主 / 终端为主"), "CmdOrCtrl+E")?, &i("world", t("Next World", "换一个世界"), "CmdOrCtrl+Shift+E")?, &i("quiet", t("Hide Names (for Pictures)", "隐藏名称（截图用）"), "CmdOrCtrl+Shift+H")?, &i("ask", t("Ask About This Computer", "问问这台电脑"), "CmdOrCtrl+J")?, &sep()?, &i("bigger", t("Bigger Text", "放大文字"), "CmdOrCtrl+=")?, &i("smaller", t("Smaller Text", "缩小文字"), "CmdOrCtrl+-")?, &sep()?, &PredefinedMenuItem::fullscreen(app, Some(t("Full Screen", "全屏")))?])?;
    Menu::with_items(app, &[&main, &shell, &edit, &view])
}

fn main() {
    if std::env::args().nth(1).as_deref() == Some("mcp") {
        return link::serve();
    }
    // With the driver of NVIDIA the web view of Linux may show an empty window unless this is set
    #[cfg(target_os = "linux")]
    if std::path::Path::new("/proc/driver/nvidia/version").exists() && std::env::var_os("WEBKIT_DISABLE_DMABUF_RENDERER").is_none() {
        std::env::set_var("WEBKIT_DISABLE_DMABUF_RENDERER", "1");
    }
    let app = tauri::Builder::default().plugin(tauri_plugin_opener::init());
    // Elsewhere a menu would take Ctrl+C and Ctrl+W away from the shell: there the window has the keys itself
    #[cfg(target_os = "macos")]
    let app = app.menu(menu).on_menu_event(|app, e| {
        let _ = app.emit("command", e.id().as_ref());
    });
    let app = app
        .manage(Arc::new(Deck::default()))
        .invoke_handler(tauri::generate_handler![shell_open, shell_write, shell_drawn, shell_resize, shell_close, shell_info, host, last_stats, pace, history, moment, ask_tools, ask, ask_stop, own_path, leave, report])
        .setup(|app| {
            let mut w = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into())).title("Orbitdeck").inner_size(1440.0, 900.0).min_inner_size(820.0, 520.0).maximized(true).background_color(tauri::window::Color(6, 8, 12, 255)).theme(Some(tauri::Theme::Dark)).disable_drag_drop_handler();
            #[cfg(target_os = "macos")]
            {
                w = w.title_bar_style(tauri::TitleBarStyle::Overlay).hidden_title(true);
            }
            if std::env::var_os("ORBITDECK_SELFTEST").is_some() {
                w = w.initialization_script("window.__SELFTEST = true");
                // On a developer's Mac it stays in the background
                if cfg!(target_os = "macos") {
                    w = w.focused(false);
                }
            }
            w = w.on_navigation(|u| matches!(u.scheme(), "tauri" | "about") || u.host_str().is_some_and(|h| h == "tauri.localhost" || h == "localhost"));
            w.build()?;
            let h = app.handle().clone();
            app.state::<Bridge>().inner().clone().run(move |e, v| h.emit(e, v).is_ok());
            Ok(())
        })
        // The window asks first whether something is still running in a tab
        .on_window_event(|w, e| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                let _ = w.emit("command", "quit");
            }
        })
        .build(tauri::generate_context!())
        .expect("Orbitdeck could not start");
    app.run(|app, e| {
        if let RunEvent::Exit = e {
            app.state::<Bridge>().asker.stop();
            app.state::<Bridge>().shells.close_all();
        }
    });
}
/// Only for the check of the finished program: writes what the window has found out, and ends
#[tauri::command]
fn report(app: AppHandle, text: String, picture: Vec<u8>) {
    if let Some(p) = std::env::var_os("ORBITDECK_SELFTEST") {
        let p = std::path::PathBuf::from(p);
        let _ = std::fs::write(p.with_extension("png"), picture);
        let _ = std::fs::write(p, text);
        app.exit(0);
    }
}
#[tauri::command]
fn leave(app: AppHandle) {
    app.exit(0);
}
