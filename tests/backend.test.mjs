import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nebula-node-'));
process.env.NODE_ENV = 'test';
process.env.DATABASE_PATH = path.join(tmp, 'test.sqlite');
process.env.ADMIN_API_TOKEN = 'test-admin-token';
process.env.ANALYTICS_SALT = 'test-salt';
const { app } = await import('../server.js');

async function request(method, route, body, token) {
  const server = app.listen(0);
  const port = server.address().port;
  try {
    const response = await fetch(`http://127.0.0.1:${port}${route}`, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  } finally { server.close(); }
}

test('health endpoint works', async () => {
  const r = await request('GET', '/api/health');
  assert.equal(r.status, 200);
  assert.equal(r.body.ok, true);
});

test('design partner enquiry persists and returns without SMTP', async () => {
  const r = await request('POST', '/api/design-partner', {
    form_type: 'design_partner',
    fields: { name: 'Ada Lovelace', email: 'ada@example.com', organization: 'Analytical Engines', role: 'Platform Engineer', environment: 'GPU infrastructure', challenges: 'We need clear incident context across our fleet.', message: '', website: '' },
    attribution: { utm_source: 'test', landing_page: '/' },
  });
  assert.equal(r.status, 201);
  assert.equal(r.body.ok, true);
  assert.equal(r.body.email_status, 'not_configured');
});

test('invalid contact data is rejected server-side', async () => {
  const r = await request('POST', '/api/contact', { form_type: 'contact', fields: { name: 'x', email: 'not-an-email', subject: '', message: 'short' } });
  assert.equal(r.status, 422);
});

test('honeypot is accepted silently without persistence response detail', async () => {
  const r = await request('POST', '/api/contact', { form_type: 'contact', fields: { name: 'Bot', email: 'bot@example.com', organization: '', subject: 'Hello', message: 'This is spam', website: 'filled' } });
  assert.equal(r.status, 202);
  assert.equal(r.body.ok, true);
});

test('analytics event is accepted', async () => {
  const r = await request('POST', '/api/analytics', { event: 'hero_cta_click', page_path: '/', attribution: { utm_source: 'test' } });
  assert.equal(r.status, 201);
  assert.equal(r.body.ok, true);
});

test('lead API requires authorization and supports status updates', async () => {
  const denied = await request('GET', '/api/admin/leads');
  assert.equal(denied.status, 401);
  const listed = await request('GET', '/api/admin/leads', undefined, 'test-admin-token');
  assert.equal(listed.status, 200);
  assert.ok(listed.body.leads.length >= 1);
  const id = listed.body.leads[0].id;
  const updated = await request('PATCH', `/api/admin/leads/${id}/status`, { status: 'contacted' }, 'test-admin-token');
  assert.equal(updated.status, 200);
  assert.equal(updated.body.lead.status, 'contacted');
});
