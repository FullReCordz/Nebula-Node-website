import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';

const databasePath = process.env.DATABASE_PATH || './data/nebula-node.sqlite';
const resolvedPath = path.resolve(databasePath);
fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

export const db = new Database(resolvedPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS enquiries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    form_type TEXT NOT NULL CHECK (form_type IN ('design_partner', 'contact')),
    name TEXT NOT NULL,
    email TEXT NOT NULL,
    organization TEXT,
    role TEXT,
    environment TEXT,
    challenges TEXT,
    subject TEXT,
    message TEXT,
    status TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'qualified', 'converted', 'closed')),
    attribution_json TEXT NOT NULL DEFAULT '{}',
    ip_hash TEXT,
    email_status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_enquiries_created_at ON enquiries(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_enquiries_status ON enquiries(status);
  CREATE INDEX IF NOT EXISTS idx_enquiries_form_type ON enquiries(form_type);

  CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_name TEXT NOT NULL,
    form_type TEXT,
    page_path TEXT,
    source TEXT,
    medium TEXT,
    campaign TEXT,
    referrer TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    ip_hash TEXT,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_analytics_created_at ON analytics_events(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_analytics_event_name ON analytics_events(event_name);
`);

const insertEnquiry = db.prepare(`
  INSERT INTO enquiries
    (form_type, name, email, organization, role, environment, challenges, subject, message,
     attribution_json, ip_hash, email_status, created_at, updated_at)
  VALUES
    (@form_type, @name, @email, @organization, @role, @environment, @challenges, @subject, @message,
     @attribution_json, @ip_hash, @email_status, @created_at, @updated_at)
`);

export function createEnquiry(enquiry) {
  const result = insertEnquiry.run(enquiry);
  return getEnquiry(Number(result.lastInsertRowid));
}

export function getEnquiry(id) {
  return db.prepare('SELECT * FROM enquiries WHERE id = ?').get(id);
}

export function listEnquiries({ status, formType, limit = 100, offset = 0 } = {}) {
  const clauses = [];
  const values = [];
  if (status) { clauses.push('status = ?'); values.push(status); }
  if (formType) { clauses.push('form_type = ?'); values.push(formType); }
  values.push(Math.min(Math.max(Number(limit) || 100, 1), 250));
  values.push(Math.max(Number(offset) || 0, 0));
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  return db.prepare(`SELECT * FROM enquiries ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...values);
}

export function updateEnquiryStatus(id, status) {
  const now = new Date().toISOString();
  db.prepare('UPDATE enquiries SET status = ?, updated_at = ? WHERE id = ?').run(status, now, id);
  return getEnquiry(id);
}

export function updateEmailStatus(id, emailStatus) {
  db.prepare('UPDATE enquiries SET email_status = ?, updated_at = ? WHERE id = ?').run(emailStatus, new Date().toISOString(), id);
}

const insertEvent = db.prepare(`
  INSERT INTO analytics_events
    (event_name, form_type, page_path, source, medium, campaign, referrer, metadata_json, ip_hash, created_at)
  VALUES
    (@event_name, @form_type, @page_path, @source, @medium, @campaign, @referrer, @metadata_json, @ip_hash, @created_at)
`);

export function createAnalyticsEvent(event) {
  const result = insertEvent.run(event);
  return { id: Number(result.lastInsertRowid), created_at: event.created_at };
}

export function closeDatabase() {
  db.close();
}
