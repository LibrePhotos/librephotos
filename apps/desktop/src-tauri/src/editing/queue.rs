use std::collections::{HashMap, VecDeque};
use std::panic::AssertUnwindSafe;
use std::path::PathBuf;
use std::sync::{Arc, Condvar, Mutex, MutexGuard};

use super::Edit;
use super::render::Cancel;
use crate::cache::LruCache;
use crate::decode::RenderError;
use crate::diskcache::DiskCache;
use crate::listing::modified_ms;
use crate::pipeline::{Reply, Waiter};
use crate::pixels::Encoded;
use crate::request::{ImageRequest, Kind};

const CACHE_BYTES: usize = 128 * 1024 * 1024;
const PICTURE_WORKERS: usize = 1;
const THUMB_WORKERS: usize = 2;

#[derive(Debug, Clone, PartialEq, Eq, Hash)]
pub struct Key {
    pub path: PathBuf,
    pub mtime: i64,
    pub size: u64,
    pub kind: Kind,
    pub w: u32,
    pub h: u32,
    pub edit: Edit,
}

impl Key {
    fn of(request: &ImageRequest, edit: &Edit) -> Option<Key> {
        let (mtime, size) = file_identity(&request.path)?;
        Some(Key {
            path: request.path.clone(),
            mtime,
            size,
            kind: request.kind,
            w: request.w,
            h: request.h,
            edit: edit.clone(),
        })
    }

    fn disk_id(&self) -> String {
        format!(
            "edit {}|{:?}|{}x{}|{}|{}|{}",
            self.edit.id(),
            self.kind,
            self.w,
            self.h,
            self.mtime,
            self.size,
            self.path.display()
        )
    }

    fn file_is_unchanged(&self) -> bool {
        file_identity(&self.path) == Some((self.mtime, self.size))
    }
}

pub fn file_identity(path: &std::path::Path) -> Option<(i64, u64)> {
    let meta = std::fs::metadata(path).ok().filter(|m| m.is_file())?;
    Some((modified_ms(&meta), meta.len()))
}

type Render = dyn Fn(&Key, &Cancel) -> Result<Encoded, RenderError> + Send + Sync;

struct Job {
    ticket: u64,
    waiters: Vec<Waiter>,
    given_up: usize,
    cancel: Arc<Cancel>,
}

#[derive(Default)]
struct State {
    tickets: u64,
    probe: VecDeque<Key>,
    pictures: VecDeque<Key>,
    thumbs: Vec<Key>,
    jobs: HashMap<Key, Job>,
}

impl State {
    fn enqueue(&mut self, key: Key, waiter: Waiter) -> bool {
        if let Some(job) = self.jobs.get_mut(&key) {
            job.waiters.push(waiter);
            return false;
        }
        self.tickets += 1;
        self.jobs.insert(
            key.clone(),
            Job {
                ticket: self.tickets,
                waiters: vec![waiter],
                given_up: 0,
                cancel: Arc::new(Cancel::default()),
            },
        );
        self.probe.push_back(key);
        true
    }

    fn give_up(&mut self, key: &Key) -> Vec<Waiter> {
        let Some(job) = self.jobs.get_mut(key) else {
            return Vec::new();
        };
        job.given_up += 1;
        if job.given_up < job.waiters.len() {
            return Vec::new();
        }
        job.cancel.cancel();
        self.probe.retain(|k| k != key);
        self.pictures.retain(|k| k != key);
        self.thumbs.retain(|k| k != key);
        self.jobs.remove(key).map_or(Vec::new(), |job| job.waiters)
    }

    fn finish(&mut self, key: &Key, ticket: u64) -> Vec<Waiter> {
        if self.jobs.get(key).is_none_or(|job| job.ticket != ticket) {
            return Vec::new();
        }
        self.jobs.remove(key).map_or(Vec::new(), |job| job.waiters)
    }

    fn started(&self, key: &Key) -> Option<(u64, Arc<Cancel>)> {
        let job = self.jobs.get(key)?;
        Some((job.ticket, job.cancel.clone()))
    }
}

struct Inner {
    state: Mutex<State>,
    probing: Condvar,
    rendering: Condvar,
    cache: Mutex<LruCache<Key, Arc<Encoded>>>,
    disk: Option<DiskCache>,
    render: Box<Render>,
}

#[derive(Clone)]
pub struct EditedPictures {
    inner: Arc<Inner>,
}

impl EditedPictures {
    pub fn new(disk: Option<DiskCache>) -> EditedPictures {
        EditedPictures::rendering_with(disk, Box::new(super::show::render_key))
    }

    fn rendering_with(disk: Option<DiskCache>, render: Box<Render>) -> EditedPictures {
        let inner = Arc::new(Inner {
            state: Mutex::new(State::default()),
            probing: Condvar::new(),
            rendering: Condvar::new(),
            cache: Mutex::new(LruCache::new(CACHE_BYTES)),
            disk,
            render,
        });
        spawn(&inner, "probe", probe);
        for _ in 0..PICTURE_WORKERS {
            spawn(&inner, "picture", |inner| {
                work(inner, |state| state.pictures.pop_front());
            });
        }
        for _ in 0..THUMB_WORKERS {
            spawn(&inner, "thumb", |inner| {
                work(inner, |state| state.thumbs.pop());
            });
        }
        EditedPictures { inner }
    }

    pub fn submit(&self, request: &ImageRequest, edit: &Edit, waiter: Waiter) {
        let Some(key) = Key::of(request, edit) else {
            let missing = format!("{} not found", request.path.display());
            return waiter(Err(RenderError::NotFound(missing)));
        };
        if let Some(hit) = self.inner.cache.lock().unwrap().get(&key) {
            return waiter(Ok(hit));
        }
        if self.inner.state().enqueue(key, waiter) {
            self.inner.probing.notify_all();
        }
    }

    pub fn forget_pictures(&self) {
        *self.inner.cache.lock().unwrap() = LruCache::new(CACHE_BYTES);
    }

    pub fn give_up(&self, request: &ImageRequest, edit: &Edit) {
        let Some(key) = Key::of(request, edit) else {
            return;
        };
        let waiters = self.inner.state().give_up(&key);
        answer(
            waiters,
            &Err(RenderError::Failed("no longer wanted".into())),
        );
    }
}

impl Inner {
    fn state(&self) -> MutexGuard<'_, State> {
        self.state.lock().unwrap()
    }

    fn remember(&self, key: &Key, encoded: &Arc<Encoded>) {
        let size = encoded.bytes.len() + 256;
        let mut cache = self.cache.lock().unwrap();
        cache.insert(key.clone(), encoded.clone(), size);
    }
}

fn spawn(inner: &Arc<Inner>, name: &str, run: impl FnOnce(&Inner) + Send + 'static) {
    let inner = inner.clone();
    std::thread::Builder::new()
        .name(format!("lpview-edited-{name}"))
        .spawn(move || run(&inner))
        .expect("start a thread for edited pictures");
}

fn answer(waiters: Vec<Waiter>, reply: &Reply) {
    for waiter in waiters {
        waiter(reply.clone());
    }
}

fn next<T>(inner: &Inner, waking: &Condvar, mut take: impl FnMut(&mut State) -> Option<T>) -> T {
    let mut state = inner.state();
    loop {
        if let Some(item) = take(&mut state) {
            return item;
        }
        state = waking.wait(state).unwrap();
    }
}

fn probe(inner: &Inner) {
    loop {
        let (key, ticket) = next(inner, &inner.probing, |state| {
            let key = state.probe.pop_front()?;
            let (ticket, _) = state.started(&key)?;
            Some((key, ticket))
        });
        let found = inner.disk.as_ref().and_then(|d| d.get(&key.disk_id()));
        if let Some(encoded) = found.map(Arc::new) {
            inner.remember(&key, &encoded);
            let waiters = inner.state().finish(&key, ticket);
            answer(waiters, &Ok(encoded));
            continue;
        }
        let mut state = inner.state();
        if state.started(&key).is_none_or(|(now, _)| now != ticket) {
            continue;
        }
        match key.kind {
            Kind::Thumb => state.thumbs.push(key),
            Kind::Full => state.pictures.push_front(key),
            Kind::Screen => state.pictures.push_back(key),
        }
        drop(state);
        inner.rendering.notify_all();
    }
}

fn work(inner: &Inner, mut take: impl FnMut(&mut State) -> Option<Key>) {
    loop {
        let (key, ticket, cancel) = next(inner, &inner.rendering, |state| {
            let key = take(state)?;
            let (ticket, cancel) = state.started(&key)?;
            Some((key, ticket, cancel))
        });
        let made = inner.cache.lock().unwrap().get(&key);
        if let Some(encoded) = made {
            let waiters = inner.state().finish(&key, ticket);
            answer(waiters, &Ok(encoded));
            continue;
        }
        let rendered = std::panic::catch_unwind(AssertUnwindSafe(|| (inner.render)(&key, &cancel)))
            .unwrap_or_else(|_| Err(RenderError::Failed("the edit render panicked".into())));
        let reply = rendered.map(Arc::new);
        if let Ok(encoded) = &reply
            && key.file_is_unchanged()
        {
            inner.remember(&key, encoded);
            if key.kind != Kind::Full
                && let Some(disk) = &inner.disk
            {
                disk.put(key.disk_id(), encoded.clone());
            }
        }
        let waiters = inner.state().finish(&key, ticket);
        answer(waiters, &reply);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::mpsc::{Receiver, Sender, channel};
    use std::time::Duration;

    const WAIT: Duration = Duration::from_secs(10);
    const QUIET: Duration = Duration::from_millis(80);

    struct Bench {
        pictures: EditedPictures,
        started: Receiver<(Key, Arc<()>)>,
        go: Sender<()>,
        file: PathBuf,
    }

    fn bench(name: &str) -> Bench {
        let file =
            std::env::temp_dir().join(format!("lpview-edited-{name}-{}", std::process::id()));
        std::fs::write(&file, b"a photo").unwrap();
        let (tell, started) = channel();
        let (go, gate) = channel::<()>();
        let gate = Mutex::new(gate);
        let render = move |key: &Key, cancel: &Cancel| {
            _ = tell.send((key.clone(), Arc::new(())));
            loop {
                if cancel.requested() {
                    return Err(RenderError::Failed("cancelled".into()));
                }
                if gate.lock().unwrap().try_recv().is_ok() {
                    return Ok(Encoded {
                        bytes: key.edit.id().as_bytes().to_vec(),
                        mime: "image/jpeg",
                        width: key.w,
                        height: key.h,
                    });
                }
                std::thread::sleep(Duration::from_millis(1));
            }
        };
        Bench {
            pictures: EditedPictures::rendering_with(None, Box::new(render)),
            started,
            go,
            file,
        }
    }

    impl Bench {
        fn request(&self, edge: u32) -> ImageRequest {
            ImageRequest {
                kind: Kind::Screen,
                path: self.file.clone(),
                w: edge,
                h: edge,
                edit: None,
            }
        }

        fn ask(&self, edge: u32, edit: &Edit) -> Receiver<Reply> {
            let (tx, rx) = channel();
            let waiter = Box::new(move |reply| _ = tx.send(reply));
            self.pictures.submit(&self.request(edge), edit, waiter);
            rx
        }

        fn next_started(&self) -> u32 {
            self.started.recv_timeout(WAIT).unwrap().0.w
        }
    }

    fn edit(exposure: f64) -> Edit {
        Edit::parse(&format!(
            r#"{{"version":1,"light":{{"exposure":{exposure}}}}}"#
        ))
        .unwrap()
    }

    #[test]
    fn one_picture_renders_at_a_time_in_the_order_asked() {
        let bench = bench("order");
        let replies = [1, 2, 3].map(|edge| bench.ask(edge, &edit(1.0)));
        assert_eq!(bench.next_started(), 1);
        assert!(bench.started.recv_timeout(QUIET).is_err());
        for (i, reply) in replies.iter().enumerate() {
            bench.go.send(()).unwrap();
            assert!(reply.recv_timeout(WAIT).unwrap().is_ok());
            if i < 2 {
                assert_eq!(bench.next_started(), i as u32 + 2);
            }
        }
    }

    #[test]
    fn pictures_nobody_waits_for_are_never_rendered_and_a_running_one_stops() {
        let bench = bench("give-up");
        let wanted = edit(1.0);
        let first = bench.ask(1, &wanted);
        let second = bench.ask(2, &wanted);
        let third = bench.ask(3, &wanted);
        assert_eq!(bench.next_started(), 1);
        bench.pictures.give_up(&bench.request(2), &wanted);
        bench.pictures.give_up(&bench.request(1), &wanted);
        assert!(second.recv_timeout(WAIT).unwrap().is_err());
        assert!(first.recv_timeout(WAIT).unwrap().is_err());
        assert_eq!(bench.next_started(), 3);
        bench.go.send(()).unwrap();
        assert!(third.recv_timeout(WAIT).unwrap().is_ok());
    }

    #[test]
    fn a_picture_asked_for_again_is_rendered_again_after_it_was_given_up() {
        let bench = bench("again");
        let wanted = edit(1.0);
        let first = bench.ask(1, &wanted);
        assert_eq!(bench.next_started(), 1);
        bench.pictures.give_up(&bench.request(1), &wanted);
        let again = bench.ask(1, &wanted);
        assert!(first.recv_timeout(WAIT).unwrap().is_err());
        assert_eq!(bench.next_started(), 1);
        bench.go.send(()).unwrap();
        assert!(again.recv_timeout(WAIT).unwrap().is_ok());
    }

    #[test]
    fn a_picture_a_second_view_still_wants_goes_on() {
        let bench = bench("shared");
        let wanted = edit(1.0);
        let first = bench.ask(1, &wanted);
        assert_eq!(bench.next_started(), 1);
        let second = bench.ask(1, &wanted);
        bench.pictures.give_up(&bench.request(1), &wanted);
        bench.go.send(()).unwrap();
        assert!(first.recv_timeout(WAIT).unwrap().is_ok());
        assert!(second.recv_timeout(WAIT).unwrap().is_ok());
        assert!(bench.started.recv_timeout(QUIET).is_err());
    }

    #[test]
    fn a_render_is_kept_for_its_recipe_and_its_file_only() {
        let bench = bench("cache");
        let show = |edge: u32, edit: &Edit| {
            let reply = bench.ask(edge, edit);
            bench.go.send(()).unwrap();
            assert_eq!(bench.next_started(), edge);
            reply.recv_timeout(WAIT).unwrap().unwrap()
        };
        let before = show(1, &edit(1.0));
        let kept = bench
            .ask(1, &edit(1.0))
            .recv_timeout(WAIT)
            .unwrap()
            .unwrap();
        assert!(Arc::ptr_eq(&before, &kept));
        let other = show(1, &edit(1.5));
        assert_ne!(other.bytes, before.bytes);
        std::fs::write(&bench.file, b"another photo").unwrap();
        show(1, &edit(1.0));
    }

    #[test]
    fn the_full_size_goes_ahead_of_pictures_that_wait() {
        let bench = bench("full");
        let wanted = edit(1.0);
        let waiting = [1, 2].map(|edge| bench.ask(edge, &wanted));
        assert_eq!(bench.next_started(), 1);
        let full = ImageRequest {
            kind: Kind::Full,
            ..bench.request(9)
        };
        let (tx, zoomed) = channel();
        bench
            .pictures
            .submit(&full, &wanted, Box::new(move |reply| _ = tx.send(reply)));
        std::thread::sleep(QUIET);
        bench.go.send(()).unwrap();
        assert_eq!(bench.next_started(), 9);
        bench.go.send(()).unwrap();
        assert!(zoomed.recv_timeout(WAIT).unwrap().is_ok());
        assert_eq!(bench.next_started(), 2);
        bench.go.send(()).unwrap();
        assert!(waiting[1].recv_timeout(WAIT).unwrap().is_ok());
    }

    #[test]
    fn pictures_can_be_forgotten() {
        let bench = bench("forget");
        let wanted = edit(1.0);
        for _ in 0..2 {
            let reply = bench.ask(1, &wanted);
            assert_eq!(bench.next_started(), 1);
            bench.go.send(()).unwrap();
            assert!(reply.recv_timeout(WAIT).unwrap().is_ok());
            bench.pictures.forget_pictures();
        }
    }

    #[test]
    fn a_missing_file_is_not_found() {
        let bench = bench("missing");
        std::fs::remove_file(&bench.file).unwrap();
        let reply = bench.ask(1, &edit(1.0)).recv_timeout(WAIT).unwrap();
        assert!(matches!(reply, Err(RenderError::NotFound(_))));
    }
}
