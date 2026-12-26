/**
 * Turso (LibSQL) Database Helper for Agri Wisdom
 *
 * Edge-native SQLite database:
 *   - Free tier: 9GB storage, 1B reads/month, 25M writes/month
 *   - No project pausing (unlike Supabase free tier)
 *   - Low latency from Vercel serverless (edge-native)
 *
 * Required env vars (optional — graceful fallback if not set):
 *   TURSO_DATABASE_URL  — e.g. libsql://your-db-name-your-org.turso.io
 *   TURSO_AUTH_TOKEN    — authentication token from Turso dashboard
 *
 * If not configured, diagnosis history and feedback are not persisted.
 */

import { createClient, type Client } from '@libsql/client/http';

// ─── Singleton Turso client ────────────────────────────────────
let _tursoClient: Client | null = null;

/**
 * Resolve supported Turso environment-variable pairs.
 *
 * The canonical names are preferred, while existing Vercel deployments may
 * still use TURSO_URL or the WEB_AGRI_WISDOM-prefixed pair.
 */
export function getTursoConfig(): { url: string; authToken: string } | null {
  const pairs = [
    { url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN },
    { url: process.env.TURSO_URL, authToken: process.env.TURSO_AUTH_TOKEN },
    {
      url: process.env.WEB_AGRI_WISDOM_TURSO_DATABASE_URL,
      authToken: process.env.WEB_AGRI_WISDOM_TURSO_AUTH_TOKEN,
    },
  ];

  const match = pairs.find(
    (pair): pair is { url: string; authToken: string } =>
      Boolean(pair.url?.trim() && pair.authToken?.trim()),
  );

  return match ? { url: match.url.trim(), authToken: match.authToken.trim() } : null;
}

export function hasTurso(): boolean {
  return getTursoConfig() !== null;
}

export function getTursoClient(): Client | null {
  if (_tursoClient) return _tursoClient;
  const config = getTursoConfig();
  if (!config) return null;

  _tursoClient = createClient({
    url: config.url,
    authToken: config.authToken,
  });

  return _tursoClient;
}

// ─── Schema initialization (auto-creates tables) ───────────────
let _schemaInitialized = false;
let _schemaPromise: Promise<void> | null = null;

export async function ensureSchema(): Promise<void> {
  if (_schemaInitialized) return;
  // Concurrent requests on a cold instance used to each re-run the DDL.
  if (!_schemaPromise) _schemaPromise = initSchema();
  await _schemaPromise;
}

async function initSchema(): Promise<void> {
  const db = getTursoClient();
  if (!db) return;

  try {
    // Diagnoses — stores each diagnosis result
    await db.execute(`
      CREATE TABLE IF NOT EXISTS diagnoses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id TEXT NOT NULL,
        crop TEXT NOT NULL,
        disease_name TEXT,
        disease_name_bn TEXT,
        confidence TEXT,
        confidence_pct INTEGER DEFAULT 0,
        severity TEXT,
        biotic_abiotic TEXT,
        cause_type TEXT,
        etl_exceeded INTEGER DEFAULT 0,
        provider TEXT,
        symptoms TEXT,
        infected_part TEXT,
        gate_results TEXT,
        ipm_recommendations TEXT,
        chemical_options TEXT,
        weather_snapshot TEXT,
        district TEXT,
        image_attached INTEGER DEFAULT 0,
        elapsed_ms INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      )
    `);

    await db.execute(`CREATE INDEX IF NOT EXISTS idx_diagnoses_crop ON diagnoses(crop)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_diagnoses_district ON diagnoses(district)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_diagnoses_created ON diagnoses(created_at)`);

    // Diagnosis feedback — user approval/rejection of diagnosis
    await db.execute(`
      CREATE TABLE IF NOT EXISTS diagnosis_feedback (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        diagnosis_id INTEGER,
        session_id TEXT NOT NULL,
        crop TEXT NOT NULL,
        disease_name TEXT,
        approved INTEGER DEFAULT 0,
        user_comment TEXT,
        correct_diagnosis TEXT,
        created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        FOREIGN KEY (diagnosis_id) REFERENCES diagnoses(id)
      )
    `);

    await db.execute(`CREATE INDEX IF NOT EXISTS idx_feedback_session ON diagnosis_feedback(session_id)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_feedback_created ON diagnosis_feedback(created_at)`);

    // Outbreak reports — crowd-sourced disease outbreak tracking
    await db.execute(`
      CREATE TABLE IF NOT EXISTS outbreak_reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        district TEXT NOT NULL,
        crop TEXT NOT NULL,
        disease_name TEXT NOT NULL,
        reporter_hash TEXT,
        confirmed INTEGER DEFAULT 0,
        created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      )
    `);

    await db.execute(`CREATE INDEX IF NOT EXISTS idx_outbreaks_district ON outbreak_reports(district)`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_outbreaks_crop ON outbreak_reports(crop)`);

    // Analytics state — single-row table
    await db.execute(`
      CREATE TABLE IF NOT EXISTS analytics_state (
        id TEXT PRIMARY KEY DEFAULT 'main',
        total_visits INTEGER DEFAULT 0,
        unique_visitors INTEGER DEFAULT 0,
        updated_at TEXT
      )
    `);

    await db.execute(`INSERT OR IGNORE INTO analytics_state (id) VALUES ('main')`);

    // Durable text-only chat history. Attachments are intentionally not stored.
    await db.execute(`CREATE TABLE IF NOT EXISTS chat_sessions (
      id TEXT PRIMARY KEY,
      last_message_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
    )`);
    await db.execute(`CREATE TABLE IF NOT EXISTS chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
      content TEXT NOT NULL,
      provider TEXT,
      model TEXT,
      created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
      FOREIGN KEY (session_id) REFERENCES chat_sessions(id) ON DELETE CASCADE
    )`);
    await db.execute(`CREATE INDEX IF NOT EXISTS idx_chat_messages_session ON chat_messages(session_id, created_at)`);

    _schemaInitialized = true;
  } catch (err: any) {
    console.error('Turso schema init error:', err?.message || err);
  }
}

// ─── Save a diagnosis ──────────────────────────────────────────
export async function saveDiagnosis(entry: {
  session_id: string;
  crop: string;
  disease_name?: string;
  disease_name_bn?: string;
  confidence?: string;
  confidence_pct?: number;
  severity?: string;
  biotic_abiotic?: string;
  cause_type?: string;
  etl_exceeded?: boolean;
  provider?: string;
  symptoms?: string;
  infected_part?: string;
  gate_results?: string;
  ipm_recommendations?: string;
  chemical_options?: string;
  weather_snapshot?: string;
  district?: string;
  image_attached?: boolean;
  elapsed_ms?: number;
}): Promise<number | null> {
  const db = getTursoClient();
  if (!db) return null;

  try {
    await ensureSchema();
    const result = await db.execute({
      sql: `INSERT INTO diagnoses (session_id, crop, disease_name, disease_name_bn, confidence, confidence_pct,
            severity, biotic_abiotic, cause_type, etl_exceeded, provider, symptoms, infected_part,
            gate_results, ipm_recommendations, chemical_options, weather_snapshot, district, image_attached, elapsed_ms)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        entry.session_id || '',
        entry.crop || 'unknown',
        entry.disease_name || null,
        entry.disease_name_bn || null,
        entry.confidence || null,
        entry.confidence_pct || 0,
        entry.severity || null,
        entry.biotic_abiotic || null,
        entry.cause_type || null,
        entry.etl_exceeded ? 1 : 0,
        entry.provider || null,
        entry.symptoms || null,
        entry.infected_part || null,
        entry.gate_results || null,
        entry.ipm_recommendations || null,
        entry.chemical_options || null,
        entry.weather_snapshot || null,
        entry.district || null,
        entry.image_attached ? 1 : 0,
        entry.elapsed_ms || 0,
      ],
    });
    return Number(result.lastInsertRowid);
  } catch (err: any) {
    console.error('Turso saveDiagnosis error:', err?.message || err);
    return null;
  }
}

// ─── Save diagnosis feedback ───────────────────────────────────
export async function saveDiagnosisFeedback(entry: {
  diagnosis_id?: number;
  session_id: string;
  crop: string;
  disease_name?: string;
  approved: boolean;
  user_comment?: string;
  correct_diagnosis?: string;
}): Promise<number | null> {
  const db = getTursoClient();
  if (!db) return null;

  try {
    await ensureSchema();
    const result = await db.execute({
      sql: `INSERT INTO diagnosis_feedback (diagnosis_id, session_id, crop, disease_name, approved, user_comment, correct_diagnosis)
           VALUES (?, ?, ?, ?, ?, ?, ?)`,
      args: [
        entry.diagnosis_id || null,
        entry.session_id || '',
        entry.crop || 'unknown',
        entry.disease_name || null,
        entry.approved ? 1 : 0,
        entry.user_comment || null,
        entry.correct_diagnosis || null,
      ],
    });
    return Number(result.lastInsertRowid);
  } catch (err: any) {
    console.error('Turso saveDiagnosisFeedback error:', err?.message || err);
    return null;
  }
}

// ─── Save chat transcript ──────────────────────────────────────
export async function saveChatExchange(entry: {
  session_id: string;
  user_message: string;
  assistant_message: string;
  provider?: string;
  model?: string;
}): Promise<void> {
  const db = getTursoClient();
  if (!db || !entry.session_id || !entry.user_message || !entry.assistant_message) return;
  try {
    await ensureSchema();
    await db.batch([
      { sql: `INSERT OR IGNORE INTO chat_sessions (id) VALUES (?)`, args: [entry.session_id] },
      { sql: `INSERT INTO chat_messages (session_id, role, content) VALUES (?, 'user', ?)`, args: [entry.session_id, entry.user_message.slice(0, 5000)] },
      { sql: `INSERT INTO chat_messages (session_id, role, content, provider, model) VALUES (?, 'assistant', ?, ?, ?)`, args: [entry.session_id, entry.assistant_message.slice(0, 10000), entry.provider || null, entry.model || null] },
      { sql: `UPDATE chat_sessions SET last_message_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?`, args: [entry.session_id] },
    ], "write");
  } catch (err: any) {
    console.error('Turso saveChatExchange error:', err?.message || err);
  }
}

// ─── Get disease statistics ────────────────────────────────────
export async function getDiseaseStats(days: number = 30): Promise<{
  topCrops: Array<{ crop: string; count: number }>;
  topDiseases: Array<{ diseaseName: string; count: number }>;
  byDistrict: Array<{ district: string; count: number }>;
  approvedRate: number;
  totalDiagnoses: number;
}> {
  const db = getTursoClient();
  const empty = { topCrops: [], topDiseases: [], byDistrict: [], approvedRate: 0, totalDiagnoses: 0 };
  if (!db) return empty;

  try {
    await ensureSchema();
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString();

    const [cropsRes, diseasesRes, districtRes, feedbackRes, totalRes] = await Promise.all([
      // datetime(...) normalises legacy 'YYYY-MM-DD HH:MM:SS' rows and ISO rows
      // before comparing: a plain string compare dropped every row on the
      // boundary day because ' ' sorts before 'T'.
      db.execute({ sql: `SELECT crop, COUNT(*) as count FROM diagnoses WHERE datetime(created_at) >= datetime(?) GROUP BY crop ORDER BY count DESC LIMIT 20`, args: [since] }),
      db.execute({ sql: `SELECT disease_name, COUNT(*) as count FROM diagnoses WHERE datetime(created_at) >= datetime(?) AND disease_name IS NOT NULL GROUP BY disease_name ORDER BY count DESC LIMIT 20`, args: [since] }),
      db.execute({ sql: `SELECT district, COUNT(*) as count FROM diagnoses WHERE datetime(created_at) >= datetime(?) AND district IS NOT NULL GROUP BY district ORDER BY count DESC LIMIT 20`, args: [since] }),
      db.execute({ sql: `SELECT CAST(SUM(CASE WHEN approved = 1 THEN 1 ELSE 0 END) AS REAL) / MAX(COUNT(*), 1) as rate FROM diagnosis_feedback WHERE datetime(created_at) >= datetime(?)`, args: [since] }),
      db.execute({ sql: `SELECT COUNT(*) as total FROM diagnoses WHERE datetime(created_at) >= datetime(?)`, args: [since] }),
    ]);

    return {
      topCrops: cropsRes.rows.map(r => ({ crop: String(r.crop), count: Number(r.count) })),
      topDiseases: diseasesRes.rows.map(r => ({ diseaseName: String(r.disease_name), count: Number(r.count) })),
      byDistrict: districtRes.rows.map(r => ({ district: String(r.district), count: Number(r.count) })),
      approvedRate: feedbackRes.rows[0] ? Number(feedbackRes.rows[0].rate) * 100 : 0,
      totalDiagnoses: totalRes.rows[0] ? Number(totalRes.rows[0].total) : 0,
    };
  } catch (err: any) {
    console.error('Turso getDiseaseStats error:', err?.message || err);
    return empty;
  }
}
