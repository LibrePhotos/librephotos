use tauri::menu::{Menu, MenuEvent, MenuItemBuilder, MenuItemKind};
use tauri::{AppHandle, Manager, Wry};

const QUIT: &str = "quit-asking";

pub fn build(app: &AppHandle) -> tauri::Result<Menu<Wry>> {
    let menu = Menu::default(app)?;
    let Some(MenuItemKind::Submenu(first)) = menu.items()?.into_iter().next() else {
        return Ok(menu);
    };
    let items = first.items()?;
    let Some(MenuItemKind::Predefined(quit)) = items.last() else {
        return Ok(menu);
    };
    let asking = MenuItemBuilder::with_id(QUIT, quit.text()?)
        .accelerator("Cmd+Q")
        .build(app)?;
    first.remove(quit)?;
    first.append(&asking)?;
    Ok(menu)
}

pub fn on_event(app: &AppHandle, event: MenuEvent) {
    if event.id() != QUIT {
        return;
    }
    let closing = app.get_webview_window("main").is_some_and(|window| {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
        window.close().is_ok()
    });
    if !closing {
        app.exit(0);
    }
}
