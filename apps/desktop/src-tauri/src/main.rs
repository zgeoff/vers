// The window owns the program that holds the device. It passes lines between the program and the
// page, reads none of them, and starts the program again whenever it ends.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use std::{path::Path, sync::Mutex, thread, time::Duration};
use tauri::{ipc::Channel, AppHandle, Manager, State};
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

fn run_program(app: &AppHandle, folder: &Path) -> Result<(), tauri_plugin_shell::Error> {
    let (mut events, program) = app
        .shell()
        .sidecar("vers-program")?
        .args([folder])
        .spawn()?;
    let link = app.state::<Link>();
    *link.program.lock().unwrap() = Some(program);
    while let Some(event) = events.blocking_recv() {
        match event {
            CommandEvent::Stdout(line) => {
                link.tell_page(Some(String::from_utf8_lossy(&line).trim_end().to_owned()));
            }
            CommandEvent::Stderr(line) => eprintln!("{}", String::from_utf8_lossy(&line).trim_end()),
            CommandEvent::Terminated(_) => break,
            _ => {}
        }
    }
    Ok(())
}

fn keep_program(app: &AppHandle, folder: &Path) {
    loop {
        if let Err(error) = run_program(app, folder) {
            eprintln!("the program did not start: {error}");
        }
        let link = app.state::<Link>();
        *link.program.lock().unwrap() = None;
        link.tell_page(None);
        thread::sleep(RESTART_AFTER);
    }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_shell::init())
        .manage(Link::default())
        .invoke_handler(tauri::generate_handler![connect, send])
        .setup(|app| {
            // the web view keeps its own files beside this folder
            let folder = app.path().app_data_dir()?.join("save");
            let handle = app.handle().clone();
            thread::spawn(move || keep_program(&handle, &folder));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("the window failed");
}
