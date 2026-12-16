use std::ffi::OsString;
use std::io;
use std::os::unix::process::CommandExt;
use std::path::Path;
use std::process::{Child, ExitStatus, Stdio};
use std::sync::{Arc, Mutex, MutexGuard};
use std::time::{Duration, Instant};

use crate::freedesktop;

const CHECK_STEP: Duration = Duration::from_millis(20);

pub struct Running(Arc<Mutex<Child>>);

impl Running {
    pub fn start(
        program: &Path,
        args: &[OsString],
        stdout: Stdio,
        stderr: Stdio,
    ) -> io::Result<Running> {
        let mut command = freedesktop::command(program);
        command
            .args(args)
            .stdin(Stdio::null())
            .stdout(stdout)
            .stderr(stderr);
        unsafe {
            command.pre_exec(|| {
                if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGKILL) == 0 {
                    Ok(())
                } else {
                    Err(io::Error::last_os_error())
                }
            });
        }
        Ok(Running(Arc::new(Mutex::new(command.spawn()?))))
    }

    pub fn child(&self) -> MutexGuard<'_, Child> {
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn stopper(&self) -> impl FnOnce() + Send + use<> {
        let child = self.0.clone();
        move || {
            let _ = child.lock().unwrap_or_else(|e| e.into_inner()).kill();
        }
    }

    pub fn end_by(&self, deadline: Instant) -> io::Result<Option<ExitStatus>> {
        loop {
            if let Some(status) = self.child().try_wait()? {
                return Ok(Some(status));
            }
            if Instant::now() >= deadline {
                return Ok(None);
            }
            std::thread::sleep(CHECK_STEP);
        }
    }
}

impl Drop for Running {
    fn drop(&mut self) {
        let mut child = self.child();
        let _ = child.kill();
        let _ = child.wait();
    }
}
