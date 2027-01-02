// The window owns the program that holds the device. It passes lines between the program and the
// page, reads none of them, and starts the program again whenever it ends.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{path::PathBuf, sync::Mutex, thread, time::Duration};
use tauri::{
    ipc::Channel, webview::NewWindowResponse, App, AppHandle, Manager, State, Url,
    WebviewWindowBuilder,
};
use tauri_plugin_shell::{
    process::{CommandChild, CommandEvent},
    ShellExt,
};

const RESTART_AFTER: Duration = Duration::from_secs(1);

#[derive(Default)]
struct Link {
    program: Mutex<Option<CommandChild>>,
    page: Mutex<Option<Channel<Option<String>>>>,
}

impl Link {
    // None says that the program has ended
    fn tell_page(&self, line: Option<String>) {
        if let Some(page) = &*self.page.lock().unwrap() {
            // a page that reloads is gone before the next one connects
            let _ = page.send(line);
        }
    }
}

struct Folders {
    save: PathBuf,
    downloads: PathBuf,
}

#[tauri::command]
fn connect(link: State<Link>, output: Channel<Option<String>>) {
    *link.page.lock().unwrap() = Some(output);
}

#[tauri::command]
fn send(link: State<Link>, line: String) -> Result<(), String> {
    let mut program = link.program.lock().unwrap();
    let program = program.as_mut().ok_or("the program is not running")?;
    program
        .write(format!("{line}\n").as_bytes())
        .map_err(|error| error.to_string())
}

// True when the program left by itself, which asks for the next one.
fn run_program(app: &AppHandle, folders: &Folders) -> Result<bool, tauri_plugin_shell::Error> {
    let (mut events, program) = app
        .shell()
        .sidecar("vers-program")?
        .args([&folders.save, &folders.downloads])
        .spawn()?;
    let link = app.state::<Link>();
    *link.program.lock().unwrap() = Some(program);
    let mut has_left = false;
    while let Some(event) = events.blocking_recv() {
        match event {
            CommandEvent::Stdout(line) => {
                link.tell_page(Some(String::from_utf8_lossy(&line).trim_end().to_owned()));
            }
            CommandEvent::Stderr(line) => eprintln!("{}", String::from_utf8_lossy(&line).trim_end()),
            CommandEvent::Terminated(end) => {
                has_left = end.code == Some(0);
                break;
            }
            _ => {}
        }
    }
    Ok(has_left)
}

fn keep_program(app: &AppHandle, folders: &Folders) {
    loop {
        let has_left = run_program(app, folders).unwrap_or_else(|error| {
            eprintln!("the program did not start: {error}");
            false
        });
        let link = app.state::<Link>();
        *link.program.lock().unwrap() = None;
        link.tell_page(None);
        if !has_left {
            thread::sleep(RESTART_AFTER);
        }
    }
}

// Windows gives the app's own page an address of its own host, and Linux one of its own scheme.
fn is_own_page(address: &Url) -> bool {
    let own = if cfg!(windows) {
        "http://tauri.localhost/"
    } else {
        "tauri://localhost/"
    };
    address.as_str().starts_with(own)
}

fn open_window(app: &App) -> tauri::Result<()> {
    WebviewWindowBuilder::from_config(app, &app.config().app.windows[0])?
        .on_navigation(is_own_page)
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .build()?;
    Ok(())
}

fn find_folders(app: &App) -> tauri::Result<Folders> {
    let path = app.path();
    Ok(Folders {
        // Windows copies its other folder for apps to each computer that the player signs in to
        save: path.app_local_data_dir()?.join("save"),
        // some Linux systems name no downloads folder
        downloads: path.download_dir().or_else(|_| path.home_dir())?,
    })
}

// A second start of the app ends at once, and the window that is open comes to the front.
fn show_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_window(app)))
        .plugin(tauri_plugin_shell::init())
        .manage(Link::default())
        .invoke_handler(tauri::generate_handler![connect, send])
        .setup(|app| {
            let folders = find_folders(app)?;
            let handle = app.handle().clone();
            open_window(app)?;
            thread::spawn(move || keep_program(&handle, &folders));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the window failed");
}
