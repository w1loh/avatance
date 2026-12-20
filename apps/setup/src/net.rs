use std::ffi::c_void;
use std::ptr::{null, null_mut};

use windows_sys::Win32::Networking::WinInet::{
    HttpQueryInfoW, InternetCloseHandle, InternetOpenUrlW, InternetOpenW, InternetReadFile,
    HTTP_QUERY_CONTENT_LENGTH, HTTP_QUERY_FLAG_NUMBER, HTTP_QUERY_STATUS_CODE,
    INTERNET_FLAG_NO_CACHE_WRITE, INTERNET_FLAG_NO_UI, INTERNET_FLAG_RELOAD, INTERNET_FLAG_SECURE,
    INTERNET_OPEN_TYPE_PRECONFIG,
};

use crate::ui::wide;

const OFFLINE: &str = "サーバーに接続できませんでした。インターネットの接続を確認してください。";

struct Handle(*mut c_void);

impl Drop for Handle {
    fn drop(&mut self) {
        unsafe { InternetCloseHandle(self.0) };
    }
}

fn query(request: &Handle, info: u32) -> Option<u64> {
    let mut value = 0u32;
    let mut size = size_of::<u32>() as u32;
    let ok = unsafe {
        HttpQueryInfoW(
            request.0,
            info | HTTP_QUERY_FLAG_NUMBER,
            &mut value as *mut u32 as *mut c_void,
            &mut size,
            null_mut(),
        )
    };
    (ok != 0).then_some(value as u64)
}

pub fn get(url: &str, mut progress: impl FnMut(u64, Option<u64>)) -> Result<Vec<u8>, String> {
    let session = Handle(unsafe {
        InternetOpenW(
            wide("Avatance-Setup").as_ptr(),
            INTERNET_OPEN_TYPE_PRECONFIG,
            null(),
            null(),
            0,
        )
    });
    if session.0.is_null() {
        return Err(OFFLINE.into());
    }
    let flags = INTERNET_FLAG_RELOAD
        | INTERNET_FLAG_NO_CACHE_WRITE
        | INTERNET_FLAG_NO_UI
        | INTERNET_FLAG_SECURE;
    let request =
        Handle(unsafe { InternetOpenUrlW(session.0, wide(url).as_ptr(), null(), 0, flags, 0) });
    if request.0.is_null() {
        return Err(OFFLINE.into());
    }
    match query(&request, HTTP_QUERY_STATUS_CODE) {
        Some(200) => {}
        Some(status) => return Err(format!("ダウンロードに失敗しました（HTTP {status}）。")),
        None => return Err(OFFLINE.into()),
    }
    let total = query(&request, HTTP_QUERY_CONTENT_LENGTH);
    let mut body = Vec::with_capacity(total.unwrap_or(0) as usize);
    let mut buffer = vec![0u8; 1 << 16];
    loop {
        let mut read = 0u32;
        let ok = unsafe {
            InternetReadFile(
                request.0,
                buffer.as_mut_ptr() as *mut c_void,
                buffer.len() as u32,
                &mut read,
            )
        };
        if ok == 0 {
            return Err(
                "ダウンロードが途中で止まりました。インターネットの接続を確認してください。".into(),
            );
        }
        if read == 0 {
            break;
        }
        body.extend_from_slice(&buffer[..read as usize]);
        progress(body.len() as u64, total);
    }
    Ok(body)
}
