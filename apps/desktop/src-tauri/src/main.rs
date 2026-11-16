// Evita a janela de consola extra no Windows em release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    connecta_desktop_lib::run()
}
