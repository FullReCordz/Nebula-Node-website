import 'dotenv/config';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import nodemailer from 'nodemailer';
import { z } from 'zod';
import {
  createAnalyticsEvent,
  createEnquiry,
  getEnquiry,
  listEnquiries,
  updateEmailStatus,
  updateEnquiryStatus,
} from './db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);
const adminToken = process.env.ADMIN_API_TOKEN || '';
const analyticsSalt = process.env.ANALYTICS_SALT || 'development-only-salt';
const allowedStatuses = ['new', 'contacted', 'qualified', 'converted', 'closed'];
const allowedEvents = new Set(['page_view', 'hero_cta_click', 'design_partner_cta_click', 'form_start', 'form_submit', 'conversion']);

app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === 'true' ? 1 : false);
app.use(helmet({ contentSecurityPolicy: false }));
app.use(express.json({ limit: '32kb', strict: true }));

const enquiryLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many enquiries. Please try again later.' } });
const analyticsLimiter = rateLimit({ windowMs: 5 * 60 * 1000, limit: 120, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many analytics events.' } });

const attributionSchema = z.object({
  utm_source: z.string().trim().max(120).nullable().optional(),
  utm_medium: z.string().trim().max(120).nullable().optional(),
  utm_campaign: z.string().trim().max(120).nullable().optional(),
  landing_page: z.string().trim().max(500).nullable().optional(),
  referring_source: z.string().trim().max(1000).nullable().optional(),
}).strict().default({});

const commonSchema = z.object({
  form_type: z.enum(['design_partner', 'contact']),
  fields: z.record(z.string().trim().max(5000)),
  submitted_at: z.string().datetime().optional(),
  elapsed_ms: z.number().int().min(0).max(86400000).optional(),
  attribution: attributionSchema,
}).strict();

const analyticsSchema = z.object({
  event: z.string().trim().min(1).max(80),
  form_type: z.enum(['design_partner', 'contact']).optional(),
  page_path: z.string().trim().max(500).optional(),
  attribution: attributionSchema,
  metadata: z.record(z.unknown()).optional(),
}).strict();

const fieldRules = {
  design_partner: z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    organization: z.string().trim().min(2).max(160),
    role: z.string().trim().min(2).max(120),
    environment: z.enum(['GPU infrastructure', 'AI/ML workloads', 'Kubernetes', 'Cloud', 'Private infrastructure', 'Other']),
    challenges: z.string().trim().min(10).max(5000),
    message: z.string().trim().max(5000).optional().default(''),
    website: z.string().max(300).optional().default(''),
  }).strict(),
  contact: z.object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    organization: z.string().trim().max(160).optional().default(''),
    subject: z.string().trim().min(2).max(200),
    message: z.string().trim().min(10).max(5000),
    website: z.string().max(300).optional().default(''),
  }).strict(),
};

function ipHash(req) {
  const ip = req.ip || req.socket.remoteAddress || 'unknown';
  return crypto.createHash('sha256').update(`${analyticsSalt}:${ip}`).digest('hex');
}

function cleanNullable(value) {
  return value === undefined || value === '' ? null : value;
}

function makeTransporter() {
  if (!process.env.SMTP_HOST || !process.env.SMTP_USER || !process.env.SMTP_PASS) return null;
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
}

function enquiryText(enquiry) {
  const lines = [
    `Nebula Node ${enquiry.form_type === 'design_partner' ? 'Design Partner' : 'Contact'} enquiry`,
    `ID: ${enquiry.id}`,
    `Name: ${enquiry.name}`,
    `Email: ${enquiry.email}`,
    `Organization: ${enquiry.organization || '-'}`,
    `Role: ${enquiry.role || '-'}`,
    `Environment: ${enquiry.environment || '-'}`,
    `Subject: ${enquiry.subject || '-'}`,
    `Challenges: ${enquiry.challenges || '-'}`,
    `Message: ${enquiry.message || '-'}`,
    `Received: ${enquiry.created_at}`,
  ];
  return lines.join('\n');
}

async function notifyByEmail(enquiry) {
  const transporter = makeTransporter();
  const teamEmail = process.env.TEAM_EMAIL;
  if (!transporter || !teamEmail || !process.env.MAIL_FROM) {
    updateEmailStatus(enquiry.id, 'not_configured');
    return { sent: false, reason: 'not_configured' };
  }
  try {
    await transporter.sendMail({ from: process.env.MAIL_FROM, to: teamEmail, replyTo: enquiry.email, subject: `[Nebula Node] New ${enquiry.form_type.replace('_', ' ')} enquiry`, text: enquiryText(enquiry) });
    await transporter.sendMail({ from: process.env.MAIL_FROM, to: enquiry.email, subject: 'We received your Nebula Node enquiry', text: `Hi ${enquiry.name},\n\nThanks for reaching out to Nebula Node. We received your enquiry and will reply to ${enquiry.email}.\n\n— Nebula Node` });
    updateEmailStatus(enquiry.id, 'sent');
    return { sent: true };
  } catch (error) {
    console.error('email_delivery_failed', error.message);
    updateEmailStatus(enquiry.id, 'failed');
    return { sent: false, reason: 'delivery_failed' };
  }
}

function requireAdmin(req, res, next) {
  if (!adminToken) return res.status(503).json({ error: 'Lead monitoring is not configured.' });
  const header = req.get('authorization') || '';
  const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
  const a = Buffer.from(supplied);
  const b = Buffer.from(adminToken);
  if (!supplied || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Unauthorized.' });
  next();
}

function parseEnquiry(req, res) {
  const parsed = commonSchema.safeParse(req.body);
  if (!parsed.success) return { error: res.status(400).json({ error: 'Invalid request.', details: parsed.error.flatten() }) };
  const typed = fieldRules[parsed.data.form_type].safeParse(parsed.data.fields);
  if (!typed.success) return { error: res.status(422).json({ error: 'Invalid form fields.', details: typed.error.flatten() }) };
  return { data: parsed.data, fields: typed.data };
}

app.get('/api/health', (_req, res) => res.json({ ok: true, service: 'nebula-node-website', time: new Date().toISOString() }));

app.post('/api/design-partner', enquiryLimiter, async (req, res) => {
  const parsed = parseEnquiry(req, res);
  if (parsed.error) return parsed.error;
  const { data, fields } = parsed;
  if (fields.website) return res.status(202).json({ ok: true });
  const now = new Date().toISOString();
  const enquiry = createEnquiry({
    form_type: data.form_type, name: fields.name, email: fields.email, organization: fields.organization,
    role: fields.role, environment: fields.environment, challenges: fields.challenges, subject: null, message: cleanNullable(fields.message),
    attribution_json: JSON.stringify(data.attribution || {}), ip_hash: ipHash(req), email_status: 'pending', created_at: now, updated_at: now,
  });
  const email = await notifyByEmail(enquiry);
  res.status(201).json({ ok: true, id: enquiry.id, email_status: email.sent ? 'sent' : email.reason });
});

app.post('/api/contact', enquiryLimiter, async (req, res) => {
  const parsed = parseEnquiry(req, res);
  if (parsed.error) return parsed.error;
  const { data, fields } = parsed;
  if (fields.website) return res.status(202).json({ ok: true });
  const now = new Date().toISOString();
  const enquiry = createEnquiry({
    form_type: data.form_type, name: fields.name, email: fields.email, organization: cleanNullable(fields.organization),
    role: null, environment: null, challenges: null, subject: fields.subject, message: fields.message,
    attribution_json: JSON.stringify(data.attribution || {}), ip_hash: ipHash(req), email_status: 'pending', created_at: now, updated_at: now,
  });
  const email = await notifyByEmail(enquiry);
  res.status(201).json({ ok: true, id: enquiry.id, email_status: email.sent ? 'sent' : email.reason });
});

app.post('/api/analytics', analyticsLimiter, (req, res) => {
  const parsed = analyticsSchema.safeParse(req.body);
  if (!parsed.success || !allowedEvents.has(parsed.data.event)) return res.status(400).json({ error: 'Invalid analytics event.' });
  const { data } = parsed;
  const attribution = data.attribution || {};
  const event = createAnalyticsEvent({
    event_name: data.event, form_type: data.form_type || null, page_path: data.page_path || attribution.landing_page || null,
    source: attribution.utm_source || null, medium: attribution.utm_medium || null, campaign: attribution.utm_campaign || null,
    referrer: attribution.referring_source || null, metadata_json: JSON.stringify(data.metadata || {}), ip_hash: ipHash(req), created_at: new Date().toISOString(),
  });
  res.status(201).json({ ok: true, ...event });
});

app.get('/api/admin/leads', requireAdmin, (req, res) => {
  const status = req.query.status && allowedStatuses.includes(req.query.status) ? req.query.status : undefined;
  const formType = ['design_partner', 'contact'].includes(req.query.form_type) ? req.query.form_type : undefined;
  res.json({ ok: true, leads: listEnquiries({ status, formType, limit: req.query.limit, offset: req.query.offset }) });
});

app.patch('/api/admin/leads/:id/status', requireAdmin, express.json(), (req, res) => {
  const parsed = z.object({ status: z.enum(allowedStatuses) }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id < 1 || !getEnquiry(id)) return res.status(404).json({ error: 'Lead not found.' });
  res.json({ ok: true, lead: updateEnquiryStatus(id, parsed.data.status) });
});

app.use(express.static(__dirname, { extensions: ['html'] }));
app.use((_req, res) => res.sendFile(path.join(__dirname, 'index.html')));

export { app };

if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  app.listen(port, '0.0.0.0', () => console.log(`Nebula Node website listening on http://0.0.0.0:${port}`));
}
