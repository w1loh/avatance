#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    fs,
    io::{BufRead, BufReader},
    path::PathBuf,
    process::{Child, ChildStdout, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc::{self, RecvTimeoutError},
        Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::PageLoadEvent,
    window::Color,
    AppHandle, Manager, RunEvent, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder,
    WindowEvent,
};
use tauri_plugin_autostart::{MacosLauncher, ManagerExt};
use tauri_plugin_updater::UpdaterExt;

const ORIGIN: &str = "http://127.0.0.1:47610";

struct Server(Mutex<Option<Child>>);
struct Pending(Mutex<Vec<String>>);
static SHELL_READY: AtomicBool = AtomicBool::new(false);

fn token() -> String {
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).expect("random");
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn plain_path(path: PathBuf) -> PathBuf {
    match path.to_str().and_then(|text| text.strip_prefix(r"\\?\")) {
        Some(text) if !text.starts_with("UNC") => PathBuf::from(text),
        _ => path,
    }
}

fn start_server(app: &AppHandle, token: &str) -> std::io::Result<Child> {
    let dir = plain_path(app.path().resource_dir().map_err(std::io::Error::other)?);
    let mut command = Command::new(dir.join("avatance-server.exe"));
    command
        .current_dir(&dir)
        .env("AVATANCE_LICENSES", dir.join("licenses.json"))
        .env("AVATANCE_UI_TOKEN", token)
        .env("AVATANCE_APP_ID", &app.config().identifier)
        .env("AVATANCE_EXTENSION_DIR", dir.join("extension"))
        .env("AVATANCE_PARENT", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    command.spawn()
}

fn stop_server(app: &AppHandle) {
    let child = app.state::<Server>().0.lock().unwrap().take();
    if let Some(mut child) = child {
        drop(child.stdin.take());
        let limit = Instant::now() + Duration::from_secs(5);
        while Instant::now() < limit && matches!(child.try_wait(), Ok(None)) {
            thread::sleep(Duration::from_millis(50));
        }
        let _ = child.kill();
    }
}

fn failed<E: std::fmt::Display>(message: &'static str) -> impl FnOnce(E) -> String {
    move |error| format!("{message}（{error}）")
}

#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let handle = app.clone();
    let updater = app
        .updater_builder()
        .on_before_exit(move || {
            save_theme(&handle);
            stop_server(&handle);
        })
        .build()
        .map_err(failed("更新を準備できません。"))?;
    let update = updater
        .check()
        .await
        .map_err(failed("更新情報を取得できません。時間をおいて再度実行してください。"))?
        .ok_or_else(|| "新しいバージョンはありません。".to_string())?;
    update
        .download_and_install(|_, _| {}, || {})
        .await
        .map_err(failed("更新をダウンロードできません。時間をおいて再度実行してください。"))
}

fn theme_file(app: &AppHandle) -> Option<PathBuf> {
    app.path()
        .app_local_data_dir()
        .ok()
        .map(|dir| dir.join("theme"))
}

fn save_theme(app: &AppHandle) {
    let theme = app
        .get_webview_window("main")
        .and_then(|window| window.theme().ok());
    if let (Some(theme), Some(file)) = (theme, theme_file(app)) {
        let _ = fs::write(
            file,
            if theme == Theme::Dark {
                "dark"
            } else {
                "light"
            },
        );
    }
}

fn enter(window: &WebviewWindow, url: &str) {
    let _ = window.eval(format!("enter({})", serde_json::json!(url)));
}

fn entered(window: &WebviewWindow) -> bool {
    window
        .url()
        .is_ok_and(|url| url.as_str().starts_with(ORIGIN))
}

fn wait_for_shell() {
    let limit = Instant::now() + Duration::from_secs(10);
    while !SHELL_READY.load(Ordering::Acquire) && Instant::now() < limit {
        thread::sleep(Duration::from_millis(20));
    }
}

fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

fn fail(app: &AppHandle, message: &str) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.eval(format!(
            "document.getElementById('message').textContent = {}",
            serde_json::json!(message)
        ));
    }
    show(app);
}

fn watch_ready(app: AppHandle, stdout: ChildStdout) -> mpsc::Receiver<()> {
    let (sender, receiver) = mpsc::channel();
    thread::spawn(move || {
        for line in BufReader::new(stdout).split(b'\n') {
            match line {
                Ok(line) if line.trim_ascii() == b"ready" => {
                    let _ = sender.send(());
                }
                Ok(line) if line.trim_ascii() == b"show" => show(&app),
                Ok(_) => {}
                Err(_) => break,
            }
        }
    });
    receiver
}

fn wait_for_server(app: AppHandle, token: String, stdout: ChildStdout) {
    let ready = watch_ready(app.clone(), stdout);
    let limit = Instant::now() + Duration::from_secs(60);
    while Instant::now() < limit {
        let signal = ready.recv_timeout(Duration::from_millis(200));
        if signal == Err(RecvTimeoutError::Disconnected) {
            thread::sleep(Duration::from_millis(100));
        }
        let exited = match app.state::<Server>().0.lock().unwrap().as_mut() {
            Some(child) => child.try_wait().ok().flatten(),
            None => return,
        };
        if let Some(status) = exited {
            let message = if status.code() == Some(98) {
                "ポート 47610 が使用中のため、起動できません。使用中のアプリを終了後、再度起動してください。"
            } else {
                "サーバーの起動に失敗しました。再度起動してください。"
            };
            wait_for_shell();
            return fail(&app, message);
        }
        if signal.is_ok() {
            if let Some(window) = app.get_webview_window("main") {
                wait_for_shell();
                enter(&window, &format!("{ORIGIN}/auth?token={token}"));
                while !entered(&window) && Instant::now() < limit {
                    thread::sleep(Duration::from_millis(50));
                }
            }
            thread::sleep(Duration::from_secs(1));
            let pending = std::mem::take(&mut *app.state::<Pending>().0.lock().unwrap());
            if !pending.is_empty() {
                open_cards(&app, pending);
            }
            return;
        }
    }
    fail(
        &app,
        "サーバーの起動に時間がかかっています。再度起動してください。",
    );
}

fn cards(args: impl IntoIterator<Item = String>) -> Vec<String> {
    args.into_iter()
        .skip(1)
        .filter(|arg| {
            let lower = arg.to_lowercase();
            lower.ends_with(".avatance") && !lower.starts_with("avatance:")
        })
        .collect()
}

fn open_cards(app: &AppHandle, paths: Vec<String>) {
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    if !entered(&window) {
        app.state::<Pending>().0.lock().unwrap().extend(paths);
        return;
    }
    let _ = window.eval(format!(
        "(window.cards ??= []).push(...{}); dispatchEvent(new Event('cards'))",
        serde_json::json!(paths)
    ));
    show(app);
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Avatance を開く", true, None::<&str>)?;
    let enabled = app.autolaunch().is_enabled().unwrap_or(false);
    let auto = CheckMenuItem::with_id(
        app,
        "auto",
        "Windows の起動時に開始",
        true,
        enabled,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "終了", true, None::<&str>)?;
    let menu = Menu::with_items(
        app,
        &[&open, &auto, &PredefinedMenuItem::separator(app)?, &quit],
    )?;
    TrayIconBuilder::new()
        .icon(app.default_window_icon().expect("icon").clone())
        .tooltip("Avatance")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "open" => show(app),
            "auto" => {
                let manager = app.autolaunch();
                let on = manager.is_enabled().unwrap_or(false);
                let _ = if on {
                    manager.disable()
                } else {
                    manager.enable()
                };
                let _ = auto.set_checked(manager.is_enabled().unwrap_or(on));
            }
            "quit" => {
                save_theme(app);
                app.exit(0);
            }
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show(tray.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}

fn main() {
    let app = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, _| {
            show(app);
            let paths = cards(args);
            if !paths.is_empty() {
                open_cards(app, paths);
            }
        }))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_autostart::init(
            MacosLauncher::LaunchAgent,
            Some(vec!["--hidden"]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![install_update])
        .manage(Server(Mutex::new(None)))
        .manage(Pending(Mutex::new(cards(std::env::args()))))
        .setup(|app| {
            let handle = app.handle().clone();
            let hidden = std::env::args().any(|arg| arg == "--hidden");
            let theme = theme_file(&handle)
                .and_then(|file| fs::read_to_string(file).ok())
                .filter(|theme| theme == "dark" || theme == "light");
            let background = |dark: bool| {
                if dark {
                    Color(0x21, 0x21, 0x21, 255)
                } else {
                    Color(0xfc, 0xfc, 0xfb, 255)
                }
            };
            let shell = theme.as_ref().map_or("index.html".into(), |theme| {
                format!("index.html?theme={theme}")
            });
            let window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App(shell.into()))
                .title("Avatance")
                .decorations(false)
                .shadow(true)
                .background_color(background(theme.as_deref() == Some("dark")))
                .general_autofill_enabled(false)
                .on_page_load(|_, payload| {
                    if payload.event() == PageLoadEvent::Finished {
                        SHELL_READY.store(true, Ordering::Release);
                    }
                })
                .inner_size(1280.0, 820.0)
                .min_inner_size(900.0, 600.0)
                .visible(!hidden)
                .disable_drag_drop_handler()
                .on_navigation(|url| {
                    url.as_str().starts_with(&format!("{ORIGIN}/"))
                        || url.host_str() == Some("tauri.localhost")
                        || url.scheme() == "tauri"
                })
                .build()?;
            if theme.is_none() && window.theme().ok() == Some(Theme::Dark) {
                let _ = window.set_background_color(Some(background(true)));
            }
            build_tray(&handle)?;

            let token = token();
            match start_server(&handle, &token) {
                Ok(mut child) => {
                    let stdout = child.stdout.take().expect("stdout");
                    *app.state::<Server>().0.lock().unwrap() = Some(child);
                    thread::spawn(move || wait_for_server(handle, token, stdout));
                }
                Err(_) => {
                    thread::spawn(move || {
                        wait_for_shell();
                        fail(
                            &handle,
                            "サーバーの起動に失敗しました。再度インストールしてください。",
                        );
                    });
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                save_theme(window.app_handle());
                let _ = window.hide();
            }
        })
        .build(tauri::generate_context!())
        .expect("failed to start");

    app.run(|app, event| {
        if let RunEvent::Exit = event {
            stop_server(app);
        }
    });
}
