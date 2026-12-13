use std::panic::AssertUnwindSafe;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Condvar, Mutex};

pub type Loaded = Result<Vec<u8>, String>;
type Load = dyn Fn(&Path) -> Loaded + Send + Sync;

struct Wanted {
    number: u64,
    path: PathBuf,
    respond: Box<dyn FnOnce(Loaded) + Send>,
}

struct Inner {
    waiting: Mutex<Option<Wanted>>,
    asked: Condvar,
    load: Box<Load>,
}

#[derive(Clone)]
pub struct EditSources {
    inner: Arc<Inner>,
}

impl Default for EditSources {
    fn default() -> Self {
        EditSources::loading_with(Box::new(super::source::source_file))
    }
}

impl EditSources {
    fn loading_with(load: Box<Load>) -> EditSources {
        let inner = Arc::new(Inner {
            waiting: Mutex::new(None),
            asked: Condvar::new(),
            load,
        });
        let worker = inner.clone();
        std::thread::Builder::new()
            .name("lpview-edit-source".into())
            .spawn(move || worker.run())
            .expect("start the thread for edit sources");
        EditSources { inner }
    }

    pub fn ask(&self, number: u64, path: PathBuf, respond: impl FnOnce(Loaded) + Send + 'static) {
        let wanted = Wanted {
            number,
            path,
            respond: Box::new(respond),
        };
        let left = self.inner.waiting.lock().unwrap().replace(wanted);
        self.inner.asked.notify_one();
        refuse(left);
    }

    pub fn give_up(&self, up_to: u64) {
        let left = self
            .inner
            .waiting
            .lock()
            .unwrap()
            .take_if(|w| w.number <= up_to);
        refuse(left);
    }
}

fn refuse(wanted: Option<Wanted>) {
    if let Some(wanted) = wanted {
        (wanted.respond)(Err("no longer wanted".into()));
    }
}

impl Inner {
    fn next(&self) -> Wanted {
        let mut waiting = self.waiting.lock().unwrap();
        loop {
            if let Some(wanted) = waiting.take() {
                return wanted;
            }
            waiting = self.asked.wait(waiting).unwrap();
        }
    }

    fn run(&self) {
        loop {
            let wanted = self.next();
            let loaded = std::panic::catch_unwind(AssertUnwindSafe(|| (self.load)(&wanted.path)))
                .unwrap_or_else(|_| Err("the photo could not be decoded".into()));
            (wanted.respond)(loaded);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{Receiver, channel};
    use std::time::Duration;

    const WAIT: Duration = Duration::from_secs(10);

    fn ask(sources: &EditSources, number: u64, path: &str) -> Receiver<Loaded> {
        let (tx, rx) = channel();
        sources.ask(number, path.into(), move |loaded| _ = tx.send(loaded));
        rx
    }

    #[test]
    fn a_decoder_that_panics_is_answered_and_the_next_photo_still_opens() {
        let sources = EditSources::loading_with(Box::new(|path| {
            assert!(path != Path::new("bad"), "a broken file");
            Ok(vec![1])
        }));
        assert!(ask(&sources, 1, "bad").recv_timeout(WAIT).unwrap().is_err());
        assert!(ask(&sources, 2, "good").recv_timeout(WAIT).unwrap().is_ok());
    }

    #[test]
    fn one_photo_loads_at_a_time_and_only_the_last_one_asked_for_waits() {
        let (tell, started) = channel();
        let (go, gate) = channel::<()>();
        let gate = Mutex::new(gate);
        let sources = EditSources::loading_with(Box::new(move |path| {
            _ = tell.send(path.to_path_buf());
            _ = gate.lock().unwrap().recv_timeout(WAIT);
            Ok(Vec::new())
        }));
        let first = ask(&sources, 1, "1");
        assert_eq!(started.recv_timeout(WAIT).unwrap(), Path::new("1"));
        let replaced = ask(&sources, 2, "2");
        let closed = ask(&sources, 3, "3");
        assert!(replaced.recv_timeout(WAIT).unwrap().is_err());
        sources.give_up(2);
        assert!(closed.try_recv().is_err(), "a later photo stays wanted");
        sources.give_up(3);
        assert!(closed.recv_timeout(WAIT).unwrap().is_err());
        let last = ask(&sources, 4, "4");
        go.send(()).unwrap();
        assert!(first.recv_timeout(WAIT).unwrap().is_ok());
        assert_eq!(started.recv_timeout(WAIT).unwrap(), Path::new("4"));
        go.send(()).unwrap();
        assert!(last.recv_timeout(WAIT).unwrap().is_ok());
    }
}
