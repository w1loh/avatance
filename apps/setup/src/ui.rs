use std::ptr::null_mut;
use std::sync::{Arc, Mutex};
use std::thread;

use windows_sys::core::HRESULT;
use windows_sys::Win32::Foundation::{HWND, LPARAM, S_OK, WPARAM};
use windows_sys::Win32::UI::Controls::{
    TaskDialogIndirect, TASKDIALOGCONFIG, TDCBF_CANCEL_BUTTON, TDE_CONTENT, TDF_CALLBACK_TIMER,
    TDF_SHOW_MARQUEE_PROGRESS_BAR, TDM_CLICK_BUTTON, TDM_SET_ELEMENT_TEXT,
    TDM_SET_MARQUEE_PROGRESS_BAR, TDM_SET_PROGRESS_BAR_MARQUEE, TDM_SET_PROGRESS_BAR_POS,
    TDN_CREATED, TDN_TIMER,
};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    MessageBoxW, SendMessageW, IDCANCEL, IDYES, MB_ICONERROR, MB_YESNO,
};

const TITLE: &str = "Avatance セットアップ";

pub fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain(Some(0)).collect()
}

#[derive(Default)]
struct View {
    text: String,
    percent: Option<u32>,
    revision: u32,
    shown: u32,
    marquee: bool,
    finished: bool,
}

#[derive(Clone)]
pub struct Status(Arc<Mutex<View>>);

impl Status {
    pub fn show(&self, text: &str, percent: Option<u32>) {
        let mut view = self.0.lock().unwrap();
        if view.text != text || view.percent != percent {
            view.text = text.to_owned();
            view.percent = percent;
            view.revision += 1;
        }
    }
}

unsafe fn marquee(hwnd: HWND, on: bool) {
    SendMessageW(hwnd, TDM_SET_MARQUEE_PROGRESS_BAR as u32, on as WPARAM, 0);
    SendMessageW(hwnd, TDM_SET_PROGRESS_BAR_MARQUEE as u32, on as WPARAM, 30);
}

unsafe extern "system" fn callback(
    hwnd: HWND,
    message: u32,
    _: WPARAM,
    _: LPARAM,
    data: isize,
) -> HRESULT {
    if message == TDN_CREATED as u32 {
        marquee(hwnd, true);
        return S_OK;
    }
    if message != TDN_TIMER as u32 {
        return S_OK;
    }
    let (finished, update) = {
        let mut view = (*(data as *const Mutex<View>)).lock().unwrap();
        let update = (view.shown != view.revision).then(|| {
            view.shown = view.revision;
            let toggle = view.marquee != view.percent.is_none();
            view.marquee = view.percent.is_none();
            (wide(&view.text), view.percent, toggle)
        });
        (view.finished, update)
    };
    if finished {
        SendMessageW(hwnd, TDM_CLICK_BUTTON as u32, IDCANCEL as WPARAM, 0);
        return S_OK;
    }
    let Some((text, percent, toggle)) = update else {
        return S_OK;
    };
    SendMessageW(
        hwnd,
        TDM_SET_ELEMENT_TEXT as u32,
        TDE_CONTENT as WPARAM,
        text.as_ptr() as LPARAM,
    );
    if toggle {
        marquee(hwnd, percent.is_none());
    }
    if let Some(percent) = percent {
        SendMessageW(
            hwnd,
            TDM_SET_PROGRESS_BAR_POS as u32,
            percent.min(100) as WPARAM,
            0,
        );
    }
    S_OK
}

pub fn progress<T: Send + 'static>(
    text: &str,
    work: impl FnOnce(&Status) -> Result<T, String> + Send + 'static,
) -> Option<Result<T, String>> {
    let status = Status(Arc::new(Mutex::new(View {
        text: text.to_owned(),
        marquee: true,
        ..Default::default()
    })));
    let result = Arc::new(Mutex::new(None));
    {
        let (status, result) = (status.clone(), result.clone());
        thread::spawn(move || {
            let done = work(&status);
            *result.lock().unwrap() = Some(done);
            status.0.lock().unwrap().finished = true;
        });
    }
    let title = wide(TITLE);
    let content = wide(text);
    let mut config: TASKDIALOGCONFIG = unsafe { std::mem::zeroed() };
    config.cbSize = size_of::<TASKDIALOGCONFIG>() as u32;
    config.dwFlags = TDF_SHOW_MARQUEE_PROGRESS_BAR | TDF_CALLBACK_TIMER;
    config.dwCommonButtons = TDCBF_CANCEL_BUTTON;
    config.pszWindowTitle = title.as_ptr();
    config.pszContent = content.as_ptr();
    config.pfCallback = Some(callback);
    config.lpCallbackData = Arc::as_ptr(&status.0) as isize;
    unsafe { TaskDialogIndirect(&config, null_mut(), null_mut(), null_mut()) };
    let done = result.lock().unwrap().take();
    done
}

pub fn ask_open(error: &str) -> bool {
    let text = wide(&format!("{error}\n\nダウンロードのページを開きますか？"));
    unsafe {
        MessageBoxW(
            null_mut(),
            text.as_ptr(),
            wide(TITLE).as_ptr(),
            MB_YESNO | MB_ICONERROR,
        ) == IDYES
    }
}
