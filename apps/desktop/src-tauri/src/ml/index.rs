use std::collections::HashMap;
use std::sync::{Mutex, MutexGuard};
use std::time::{Duration, Instant};

use half::f16;
use half::slice::HalfFloatSliceExt;
use rusqlite::{Connection, OptionalExtension};

use super::clip::EMBEDDING_DIM;
use super::tags::{dot, norm};

pub const TABLE: &str = "local_asset_embedding";
const BLOCK_ROWS: usize = 4096;
const READ_ROWS: usize = 1000;
const SLACK_ROWS: usize = 256;

pub struct Row {
    pub seq: i64,
    pub id: String,
    pub values: Vec<f16>,
}

pub trait Rows {
    fn generation(&self) -> u64;
    fn last_seq(&self) -> Result<i64, String>;
    fn count(&self) -> Result<usize, String>;
    fn between(&self, after: i64, upto: i64, limit: usize) -> Result<Vec<Row>, String>;
}

#[derive(Default)]
pub struct Matrix {
    ids: Vec<Box<str>>,
    norms: Vec<f32>,
    blocks: Vec<Vec<f16>>,
    seq: i64,
    generation: Option<u64>,
}

fn widen(row: &[f16]) -> [f32; EMBEDDING_DIM] {
    let mut out = [0f32; EMBEDDING_DIM];
    row.convert_to_f32_slice(&mut out);
    out
}

impl Matrix {
    pub fn push(&mut self, id: &str, row: &[f16]) {
        let full = BLOCK_ROWS * EMBEDDING_DIM;
        if self.blocks.last().is_none_or(|b| b.len() == full) {
            self.blocks.push(Vec::with_capacity(full));
        }
        if let Some(block) = self.blocks.last_mut() {
            block.extend_from_slice(row);
            self.ids.push(id.into());
            self.norms.push(norm(&widen(row)));
        }
    }

    fn replace(&mut self, i: usize, row: &[f16]) {
        let at = (i % BLOCK_ROWS) * EMBEDDING_DIM;
        self.blocks[i / BLOCK_ROWS][at..at + EMBEDDING_DIM].copy_from_slice(row);
        self.norms[i] = norm(&widen(row));
    }

    pub fn len(&self) -> usize {
        self.ids.len()
    }

    pub fn is_empty(&self) -> bool {
        self.ids.is_empty()
    }

    fn ranked(
        &self,
        score: impl Fn(usize, &[f32]) -> f32,
        floor: f32,
        limit: usize,
    ) -> Vec<(String, f32)> {
        let mut kept: Vec<(usize, f32)> = self
            .blocks
            .iter()
            .flat_map(|b| b.as_chunks::<EMBEDDING_DIM>().0)
            .enumerate()
            .map(|(i, row)| (i, score(i, &widen(row))))
            .filter(|(_, s)| *s >= floor)
            .collect();
        kept.sort_by(|a, b| b.1.total_cmp(&a.1).then(b.0.cmp(&a.0)));
        kept.truncate(limit);
        kept.into_iter()
            .map(|(i, s)| (self.ids[i].to_string(), s))
            .collect()
    }

    pub fn cosine(&self, query: &[f32], floor: f32, limit: usize) -> Vec<(String, f32)> {
        let qn = norm(query);
        let score = |i: usize, row: &[f32]| {
            let denominator = self.norms[i] * qn;
            if denominator > 0.0 {
                dot(row, query) / denominator
            } else {
                -1.0
            }
        };
        self.ranked(score, floor, limit)
    }

    pub fn inner_product(&self, query: &[f32], threshold: f32, limit: usize) -> Vec<(String, f32)> {
        self.ranked(|_, row| dot(row, query), threshold, limit)
    }

    fn append(&mut self, rows: &dyn Rows) -> Result<(), String> {
        let upto = rows.last_seq()?;
        let known = self.len();
        while self.seq < upto {
            let batch = rows.between(self.seq, upto, READ_ROWS)?;
            let Some(last) = batch.last() else { break };
            self.seq = last.seq;
            let mut fresh: HashMap<&str, &Row> = batch.iter().map(|r| (r.id.as_str(), r)).collect();
            let again: Vec<(usize, &Row)> = self.ids[..known]
                .iter()
                .enumerate()
                .filter_map(|(i, id)| fresh.remove(id.as_ref()).map(|r| (i, r)))
                .collect();
            for (i, row) in again {
                self.replace(i, &row.values);
            }
            for row in batch.iter().filter(|r| fresh.contains_key(r.id.as_str())) {
                self.push(&row.id, &row.values);
            }
        }
        Ok(())
    }

    pub fn refresh(&mut self, rows: &dyn Rows) -> Result<(), String> {
        let generation = rows.generation();
        if self.generation == Some(generation) {
            return Ok(());
        }
        if rows.last_seq()? < self.seq {
            *self = Matrix::default();
        }
        self.append(rows)?;
        let stored = rows.count()?;
        if stored == 0 || self.len() > stored + stored / 10 + SLACK_ROWS {
            *self = Matrix::default();
            self.append(rows)?;
        }
        self.generation = Some(generation);
        Ok(())
    }
}

pub fn decode(blob: &[u8]) -> Option<Vec<f16>> {
    (blob.len() == EMBEDDING_DIM * 2).then(|| {
        blob.as_chunks::<2>()
            .0
            .iter()
            .map(|b| f16::from_le_bytes(*b))
            .collect()
    })
}

pub fn decode_wide(blob: &[u8]) -> Option<Vec<f32>> {
    decode(blob).map(|row| widen(&row).to_vec())
}

pub fn encode(row: &[f32]) -> Vec<u8> {
    row.iter()
        .flat_map(|v| f16::from_f32(*v).to_le_bytes())
        .collect()
}

pub fn last_seq(conn: &Connection) -> rusqlite::Result<i64> {
    let sql = format!("SELECT COALESCE(MAX(seq), 0) FROM {TABLE}");
    conn.query_row(&sql, [], |r| r.get(0))
}

pub fn count(conn: &Connection) -> rusqlite::Result<usize> {
    let sql = format!("SELECT COUNT(*) FROM {TABLE}");
    let n: i64 = conn.query_row(&sql, [], |r| r.get(0))?;
    Ok(usize::try_from(n).unwrap_or(0))
}

pub fn between(
    conn: &Connection,
    model: &str,
    after: i64,
    upto: i64,
    limit: usize,
) -> rusqlite::Result<Vec<Row>> {
    let mut st = conn.prepare_cached(&format!(
        "SELECT seq, asset_id, embedding FROM {TABLE}
         WHERE seq > ?1 AND seq <= ?2 AND model = ?3 AND length(embedding) = ?4
         ORDER BY seq LIMIT ?5"
    ))?;
    let limit = i64::try_from(limit).unwrap_or(i64::MAX);
    let params = rusqlite::params![after, upto, model, EMBEDDING_DIM as i64 * 2, limit];
    let found = st.query_map(params, |r| {
        let blob: Vec<u8> = r.get(2)?;
        Ok(Row {
            seq: r.get(0)?,
            id: r.get(1)?,
            values: decode(&blob).unwrap_or_default(),
        })
    })?;
    found.collect()
}

pub fn current(conn: &Connection, model: &str, id: &str) -> rusqlite::Result<Option<Vec<f32>>> {
    let sql = format!(
        "SELECT e.embedding FROM {TABLE} e JOIN local_asset la ON la.id = e.asset_id
         WHERE e.asset_id = ?1 AND e.model = ?2
           AND e.size_bytes IS la.size_bytes AND e.modified_at IS la.modified_at"
    );
    let blob: Option<Vec<u8>> = conn.query_row(&sql, [id, model], |r| r.get(0)).optional()?;
    Ok(blob.as_deref().and_then(decode_wide))
}

struct Held {
    matrix: Matrix,
    used: Instant,
}

#[derive(Default)]
pub struct Cache {
    slot: Mutex<Option<Held>>,
}

impl Cache {
    fn lock(&self) -> MutexGuard<'_, Option<Held>> {
        self.slot.lock().unwrap_or_else(|e| e.into_inner())
    }

    pub fn with<T>(&self, rows: &dyn Rows, f: impl FnOnce(&Matrix) -> T) -> Result<T, String> {
        let mut slot = self.lock();
        let held = slot.get_or_insert_with(|| Held {
            matrix: Matrix::default(),
            used: Instant::now(),
        });
        held.matrix.refresh(rows)?;
        held.used = Instant::now();
        Ok(f(&held.matrix))
    }

    pub fn unload_idle(&self, idle: Duration) {
        if let Ok(mut slot) = self.slot.try_lock()
            && slot.as_ref().is_some_and(|h| h.used.elapsed() >= idle)
        {
            *slot = None;
        }
    }

    pub fn clear(&self) {
        *self.lock() = None;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::Cell;

    fn row(values: &[f32]) -> Vec<f32> {
        let mut v = vec![0f32; EMBEDDING_DIM];
        v[..values.len()].copy_from_slice(values);
        v
    }

    fn half_row(values: &[f32]) -> Vec<f16> {
        row(values).into_iter().map(f16::from_f32).collect()
    }

    fn matrix() -> Matrix {
        let mut m = Matrix::default();
        m.push("a", &half_row(&[10.0, 0.0]));
        m.push("b", &half_row(&[7.0, 7.0]));
        m.push("c", &half_row(&[0.0, 12.0]));
        m.push("z", &half_row(&[]));
        m
    }

    fn ids(found: Vec<(String, f32)>) -> Vec<String> {
        found.into_iter().map(|(id, _)| id).collect()
    }

    #[test]
    fn cosine_ranks_by_angle_and_keeps_the_floor() {
        let m = matrix();
        let got = m.cosine(&row(&[1.0, 0.0]), 0.15, 10);
        assert!((got[1].1 - std::f32::consts::FRAC_1_SQRT_2).abs() < 1e-6);
        assert_eq!(ids(got), ["a", "b"]);
        assert_eq!(m.cosine(&row(&[1.0, 0.0]), -1.0, 2).len(), 2);
    }

    #[test]
    fn similar_uses_the_raw_inner_product_threshold() {
        let found = matrix().inner_product(&row(&[10.0, 1.0]), 50.0, 100);
        assert_eq!(ids(found), ["a", "b"]);
    }

    #[test]
    fn blobs_round_trip_and_reject_the_wrong_length() {
        let r = row(&[1.5, -2.0]);
        assert_eq!(encode(&r).len(), 1024);
        assert_eq!(decode_wide(&encode(&r)).unwrap(), r);
        assert!(decode(&[0u8; 12]).is_none());
    }

    struct Db {
        conn: Connection,
        generation: Cell<u64>,
        reads: Cell<usize>,
    }

    const TABLES: &str =
        "CREATE TABLE local_asset (id TEXT PRIMARY KEY, size_bytes INTEGER, modified_at INTEGER);
         CREATE TABLE local_asset_embedding (seq INTEGER PRIMARY KEY AUTOINCREMENT, asset_id TEXT UNIQUE,
           model TEXT, size_bytes INTEGER, modified_at INTEGER, embedding BLOB NOT NULL);";

    impl Db {
        fn over(conn: Connection) -> Db {
            conn.execute_batch(TABLES).unwrap();
            Db {
                conn,
                generation: Cell::new(0),
                reads: Cell::new(0),
            }
        }

        fn new() -> Db {
            Db::over(Connection::open_in_memory().unwrap())
        }

        fn store(&self, id: &str, model: &str, values: &[f32]) {
            self.forget(id);
            self.conn
                .execute(
                    "INSERT INTO local_asset_embedding (asset_id, model, size_bytes, modified_at, embedding)
                     VALUES (?1, ?2, 1, 10, ?3)",
                    rusqlite::params![id, model, encode(&row(values))],
                )
                .unwrap();
        }

        fn forget(&self, id: &str) {
            self.generation.set(self.generation.get() + 1);
            self.conn
                .execute(
                    "DELETE FROM local_asset_embedding WHERE asset_id = ?1",
                    [id],
                )
                .unwrap();
        }
    }

    impl Rows for Db {
        fn generation(&self) -> u64 {
            self.generation.get()
        }
        fn last_seq(&self) -> Result<i64, String> {
            last_seq(&self.conn).map_err(|e| e.to_string())
        }
        fn count(&self) -> Result<usize, String> {
            count(&self.conn).map_err(|e| e.to_string())
        }
        fn between(&self, after: i64, upto: i64, limit: usize) -> Result<Vec<Row>, String> {
            self.reads.set(self.reads.get() + 1);
            between(&self.conn, "m", after, upto, limit).map_err(|e| e.to_string())
        }
    }

    #[test]
    fn appends_new_rows_and_replaces_rewritten_ones_without_reading_the_rest() {
        let db = Db::new();
        for i in 0..READ_ROWS + 10 {
            db.store(&format!("p{i}"), "m", &[1.0]);
        }
        db.store("old", "other", &[1.0]);
        let cache = Cache::default();
        assert_eq!(cache.with(&db, Matrix::len).unwrap(), READ_ROWS + 10);
        assert_eq!(db.reads.get(), 3);
        assert_eq!(cache.with(&db, Matrix::len).unwrap(), READ_ROWS + 10);
        assert_eq!(db.reads.get(), 3);
        db.store("p5", "m", &[0.0, 1.0]);
        db.store("new", "m", &[0.0, 2.0]);
        let found = cache
            .with(&db, |m| {
                (m.len(), ids(m.cosine(&row(&[0.0, 1.0]), 0.5, 10)))
            })
            .unwrap();
        assert_eq!(db.reads.get(), 4);
        let want = vec!["new".to_string(), "p5".to_string()];
        assert_eq!(found, (READ_ROWS + 11, want));
    }

    #[test]
    fn forgets_deleted_rows_once_they_pile_up_and_everything_after_a_clear() {
        let db = Db::new();
        for i in 0..600 {
            db.store(&format!("p{i}"), "m", &[1.0]);
        }
        let cache = Cache::default();
        cache.with(&db, Matrix::len).unwrap();
        db.forget("p0");
        assert_eq!(cache.with(&db, Matrix::len).unwrap(), 600);
        for i in 0..400 {
            db.forget(&format!("p{i}"));
        }
        assert_eq!(cache.with(&db, Matrix::len).unwrap(), 200);
        for i in 400..600 {
            db.forget(&format!("p{i}"));
        }
        assert!(cache.with(&db, Matrix::is_empty).unwrap());
    }

    #[test]
    fn starts_over_when_the_table_was_made_again() {
        let db = Db::new();
        for i in 0..5 {
            db.store(&format!("p{i}"), "m", &[1.0]);
        }
        let cache = Cache::default();
        assert_eq!(cache.with(&db, Matrix::len).unwrap(), 5);
        db.conn
            .execute_batch("DROP TABLE local_asset; DROP TABLE local_asset_embedding;")
            .unwrap();
        db.conn.execute_batch(TABLES).unwrap();
        db.store("new", "m", &[1.0]);
        let found = cache
            .with(&db, |m| ids(m.cosine(&row(&[1.0]), 0.5, 10)))
            .unwrap();
        assert_eq!(found, ["new"]);
    }

    #[test]
    fn an_idle_matrix_is_freed() {
        let db = Db::new();
        db.store("a", "m", &[1.0]);
        let cache = Cache::default();
        cache.with(&db, Matrix::len).unwrap();
        cache.unload_idle(Duration::from_secs(300));
        assert!(cache.lock().is_some());
        cache.unload_idle(Duration::ZERO);
        assert!(cache.lock().is_none());
    }

    #[test]
    fn compares_only_with_the_embedding_of_the_files_current_version() {
        let db = Db::new();
        db.store("a", "m", &[1.0]);
        db.conn
            .execute("INSERT INTO local_asset VALUES ('a', 1, 10)", [])
            .unwrap();
        assert_eq!(current(&db.conn, "m", "a").unwrap(), Some(row(&[1.0])));
        assert_eq!(current(&db.conn, "other", "a").unwrap(), None);
        db.conn
            .execute("UPDATE local_asset SET modified_at = 11", [])
            .unwrap();
        assert_eq!(current(&db.conn, "m", "a").unwrap(), None);
    }

    #[test]
    #[ignore = "a measurement: 200,000 rows on disk"]
    fn measures_200k_rows() {
        let path = std::env::temp_dir().join(format!("lpview-matrix-{}.db", std::process::id()));
        let _ = std::fs::remove_file(&path);
        let db = Db::over(Connection::open(&path).unwrap());
        let mut seed = 1u32;
        let mut next = || {
            seed ^= seed << 13;
            seed ^= seed >> 17;
            seed ^= seed << 5;
            seed as f32 / u32::MAX as f32 - 0.5
        };
        db.conn.execute_batch("BEGIN").unwrap();
        for i in 0..200_000 {
            let values: Vec<f32> = (0..EMBEDDING_DIM).map(|_| next()).collect();
            let id = format!("00000000-0000-0000-0000-{i:012}");
            db.store(&id, "m", &values);
        }
        db.conn.execute_batch("COMMIT").unwrap();
        let cache = Cache::default();
        let started = Instant::now();
        cache.with(&db, Matrix::len).unwrap();
        println!("load {:?}", started.elapsed());
        let query: Vec<f32> = (0..EMBEDDING_DIM).map(|_| next()).collect();
        for _ in 0..3 {
            let started = Instant::now();
            let found = cache.with(&db, |m| m.cosine(&query, 0.1, 1000)).unwrap();
            println!("search {:?} ({})", started.elapsed(), found.len());
        }
        db.store("new", "m", &[1.0]);
        let started = Instant::now();
        cache.with(&db, Matrix::len).unwrap();
        println!("append {:?}", started.elapsed());
        drop(db);
        let _ = std::fs::remove_file(path);
    }
}
