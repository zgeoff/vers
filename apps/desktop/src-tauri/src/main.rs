// The window owns the program that holds the device. It passes lines between the program and the
// page, reads none of them, and starts the program again whenever it ends.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{
    env, fs,
    path::{Path, PathBuf},
    process::{exit, Command},
    sync::Mutex,
    thread,
    time::Duration,
};
use tauri::{
    ipc::Channel, webview::NewWindowResponse, App, AppHandle, Manager, State, Url,
    WebviewWindowBuilder, Window, WindowEvent,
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

fn read_number(path: &Path) -> Option<u64> {
    fs::read_to_string(path).ok()?.trim().parse().ok()
}

// The build that the player chose to update to, when it is newer than this one. A build that nobody
// released has no number, and never leaves its place to another.
fn find_chosen_build(save: &Path) -> Option<PathBuf> {
    let own = read_number(&env::current_exe().ok()?.with_file_name("build.txt"))?;
    let builds = save.join("builds");
    let chosen = read_number(&builds.join("current.txt"))?;
    let app = builds
        .join(chosen.to_string())
        .join("vers")
        .join(format!("vers-desktop{}", env::consts::EXE_SUFFIX));
    (chosen > own && app.is_file()).then_some(app)
}

// Opens the other build in place of this one. Windows lets go of the lock that keeps one window open
// only on the window's own thread.
fn hand_over(app: &AppHandle, save: &Path, build: &Path) -> ! {
    tauri_plugin_single_instance::destroy(app);
    let opened = Command::new(build).spawn().or_else(|error| {
        eprintln!("the newer build did not start: {error}");
        // or each later start would try that build again, and open nothing
        fs::remove_file(save.join("builds/current.txt"))?;
        Command::new(env::current_exe()?).spawn()
    });
    exit(if opened.is_ok() { 0 } else { 1 });
}

fn keep_program(app: &AppHandle, folders: &Folders) {
    loop {
        if let Some(build) = find_chosen_build(&folders.save) {
            let handle = app.clone();
            let save = folders.save.clone();
            let _ = app.run_on_main_thread(move || hand_over(&handle, &save, &build));
            return;
        }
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
    let save = match env::var_os("VERS_SAVE_FOLDER") {
        // a check of the app plays on files of its own
        Some(folder) => folder.into(),

        // Windows copies its other folder for apps to each computer that the player signs in to
        None => path.app_local_data_dir()?.join("save"),
    };
    Ok(Folders {
        save,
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

// The app ends with its window, and its program ends when its input closes. Tauri would close the web
// view or hide the window first. On Windows both wait for Edge's program behind the web view, and
// while that hangs, the app runs on with no window to see.
fn end_with_window(_: &Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { .. } = event {
        exit(0);
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_window(app)))
        .plugin(tauri_plugin_shell::init())
        .manage(Link::default())
        .invoke_handler(tauri::generate_handler![connect, send])
        .on_window_event(end_with_window)
        .setup(|app| {
            let folders = find_folders(app)?;
            let handle = app.handle().clone();
            if let Some(build) = find_chosen_build(&folders.save) {
                hand_over(&handle, &folders.save, &build);
            }
            open_window(app)?;
            thread::spawn(move || keep_program(&handle, &folders));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the window failed");
}
