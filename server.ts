import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  ALLOWED_STATUS_TRANSITIONS,
  DUPLICATE_RADIUS_METERS,
  estimateDataUrlBytes,
  isValidCategory,
  isValidDataUrlImage,
  isValidSeverity,
  isValidStatus,
  MAX_PHOTO_BYTES,
} from './shared/types.ts';
import {
  getAdminEmailHint,
  isEnvPasscodeConfigured,
  isSetupRequired,
  requireAdminAuth,
  setupInitialAdminPasscode,
  signAdminToken,
  verifyAdminPasscode,
} from './server/auth.ts';
import { analyzeIssuePhoto } from './server/gemini.ts';
import { createRateLimiter } from './server/rateLimit.ts';
import {
  adminUpdateIssue,
  createIssue,
  findNearbyOpenIssues,
  getIssueStats,
  getPhotoAsset,
  getPublicIssueById,
  initStore,
  listAdminIssues,
  listPublicIssues,
  supportIssue,
} from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production';

initStore();

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1.5mb' }));

const aiLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 10,
  message: 'Too many AI photo analyses. Please wait a minute and try again.',
});

const submitLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 8,
  message: 'Submission rate limit reached. Please wait a minute before filing another report.',
});

const supportLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 30,
  message: 'Too many support clicks. Please slow down and try again shortly.',
});

const authLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 12,
  message: 'Too many sign-in attempts. Please wait a minute and try again.',
});

function sanitizeText(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function isValidCoords(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.get('/api/stats', (_req, res) => {
  res.json(getIssueStats());
});

app.get('/api/issues', (req, res) => {
  const category = sanitizeText(req.query.category, 40);
  const status = sanitizeText(req.query.status, 30);
  const severity = sanitizeText(req.query.severity, 20);
  res.json({
    issues: listPublicIssues({
      category: category || undefined,
      status: status || undefined,
      severity: severity || undefined,
    }),
  });
});

app.get('/api/issues/nearby', (req, res) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  const category = req.query.category;

  if (!isValidCoords(lat, lng) || !isValidCategory(category)) {
    res.status(400).json({ error: 'Valid coordinates and category are required.' });
    return;
  }

  const nearby = findNearbyOpenIssues(lat, lng, category, DUPLICATE_RADIUS_METERS);
  res.json({ nearby, radiusMeters: DUPLICATE_RADIUS_METERS });
});

app.get('/api/issues/:id', (req, res) => {
  const issue = getPublicIssueById(req.params.id);
  if (!issue) {
    res.status(404).json({ error: 'No complaint found with that ID.' });
    return;
  }
  res.json({ issue });
});

app.get('/api/photos/:issueId/:kind', (req, res) => {
  const { issueId, kind } = req.params;
  if (kind !== 'before' && kind !== 'after') {
    res.status(400).json({ error: 'Invalid photo type.' });
    return;
  }
  const photo = getPhotoAsset(issueId.toUpperCase(), kind);
  if (!photo) {
    res.status(404).json({ error: 'Photo not found.' });
    return;
  }
  if (photo.redirectUrl) {
    res.redirect(302, photo.redirectUrl);
    return;
  }
  if (photo.buffer && photo.mimeType) {
    res.setHeader('Content-Type', photo.mimeType);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.send(photo.buffer);
    return;
  }
  res.status(404).json({ error: 'Photo unavailable.' });
});

app.post('/api/analyze-photo', aiLimiter, async (req, res) => {
  const imageDataUrl = req.body?.imageDataUrl;
  if (typeof imageDataUrl !== 'string' || !isValidDataUrlImage(imageDataUrl)) {
    res.status(400).json({ error: 'Please upload a valid JPEG, PNG, or WebP photograph.' });
    return;
  }
  if (estimateDataUrlBytes(imageDataUrl) > MAX_PHOTO_BYTES) {
    res.status(400).json({ error: 'Photo must be compressed under 500 KB before analysis.' });
    return;
  }

  try {
    const analysis = await analyzeIssuePhoto(imageDataUrl);
    res.json({ analysis });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to analyze the image right now.';
    res.status(502).json({
      error: message,
      fallbackAllowed: true,
    });
  }
});

app.post('/api/issues', submitLimiter, (req, res) => {
  const body = req.body ?? {};
  const title = sanitizeText(body.title, 100);
  const description = sanitizeText(body.description, 800);
  const category = body.category;
  const severity = body.severity;
  const latitude = Number(body.latitude);
  const longitude = Number(body.longitude);
  const landmark = sanitizeText(body.landmark, 180);
  const reporterName = sanitizeText(body.reporterName, 100);
  const reporterEmail = sanitizeText(body.reporterEmail, 160);
  const beforePhotoDataUrl = body.beforePhotoDataUrl;
  const aiAssisted = Boolean(body.aiAssisted);
  const confirmDuplicateOverride = Boolean(body.confirmDuplicateOverride);
  const supporterToken = sanitizeText(body.supporterToken, 80);

  if (!title || title.length < 4) {
    res.status(400).json({ error: 'Please enter a short issue title (at least 4 characters).' });
    return;
  }
  if (!description || description.length < 8) {
    res.status(400).json({ error: 'Please provide a brief description of the issue.' });
    return;
  }
  if (!isValidCategory(category)) {
    res.status(400).json({ error: 'Please select a valid issue category.' });
    return;
  }
  if (!isValidSeverity(severity)) {
    res.status(400).json({ error: 'Please select Low, Medium, or High severity.' });
    return;
  }
  if (!isValidCoords(latitude, longitude)) {
    res.status(400).json({ error: 'Please set a valid map location.' });
    return;
  }
  if (!reporterName) {
    res.status(400).json({ error: 'Your name is required (kept private and never shown publicly).' });
    return;
  }
  if (reporterEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(reporterEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address or leave it blank.' });
    return;
  }
  if (typeof beforePhotoDataUrl !== 'string' || !isValidDataUrlImage(beforePhotoDataUrl)) {
    res.status(400).json({ error: 'A valid issue photograph is required.' });
    return;
  }
  if (estimateDataUrlBytes(beforePhotoDataUrl) > MAX_PHOTO_BYTES) {
    res.status(400).json({ error: 'Compressed photo must be under 500 KB.' });
    return;
  }

  if (!confirmDuplicateOverride) {
    const nearby = findNearbyOpenIssues(latitude, longitude, category, DUPLICATE_RADIUS_METERS);
    if (nearby.length > 0) {
      res.status(409).json({
        error: `An open ${category} issue already exists within ${DUPLICATE_RADIUS_METERS} m.`,
        nearby,
      });
      return;
    }
  }

  try {
    const issue = createIssue({
      title,
      description,
      category,
      severity,
      latitude,
      longitude,
      landmark,
      reporterName,
      reporterEmail,
      beforePhotoDataUrl,
      aiAssisted,
      supporterToken,
    });
    res.status(201).json({ issue });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to save report.';
    res.status(400).json({ error: msg });
  }
});

app.post('/api/issues/:id/support', supportLimiter, (req, res) => {
  const supporterToken = sanitizeText(req.body?.supporterToken, 80);
  const result = supportIssue(req.params.id, supporterToken);
  if (!result) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  res.json(result);
});

app.get('/api/admin/auth-status', (_req, res) => {
  res.json({
    setupRequired: isSetupRequired(),
    envPasscodeConfigured: isEnvPasscodeConfigured(),
    emailHint: getAdminEmailHint(),
  });
});

app.post('/api/admin/setup', authLimiter, (req, res) => {
  if (!isSetupRequired()) {
    res.status(409).json({ error: 'Admin access is already configured.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (passcode.length < 8) {
    res.status(400).json({ error: 'Please choose an admin password of at least 8 characters.' });
    return;
  }
  const saved = setupInitialAdminPasscode(passcode);
  if (!saved) {
    res.status(409).json({ error: 'Admin access was already initialized.' });
    return;
  }
  const email = getAdminEmailHint();
  const session = signAdminToken(email);
  res.status(201).json({
    token: session.token,
    expiresAt: session.expiresAt,
    email,
  });
});

app.post('/api/admin/login', authLimiter, (req, res) => {
  if (isSetupRequired()) {
    res.status(409).json({ error: 'Please complete first-run admin setup first.' });
    return;
  }
  const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode.trim() : '';
  if (!passcode) {
    res.status(400).json({ error: 'Please enter the admin password.' });
    return;
  }
  if (!verifyAdminPasscode(passcode)) {
    res.status(401).json({ error: 'Incorrect admin password.' });
    return;
  }
  const email = getAdminEmailHint();
  const session = signAdminToken(email);
  res.json({
    token: session.token,
    expiresAt: session.expiresAt,
    email,
  });
});

app.post('/api/admin/logout', (_req, res) => {
  res.json({ ok: true });
});

app.get('/api/admin/issues', requireAdminAuth, (req, res) => {
  const category = sanitizeText(req.query.category, 40);
  const status = sanitizeText(req.query.status, 30);
  const severity = sanitizeText(req.query.severity, 20);
  res.json({
    issues: listAdminIssues({
      category: category || undefined,
      status: status || undefined,
      severity: severity || undefined,
    }),
  });
});

app.patch('/api/admin/issues/:id', requireAdminAuth, (req, res) => {
  const existing = getPublicIssueById(req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Complaint not found.' });
    return;
  }
  const status = req.body?.status;
  const note = sanitizeText(req.body?.note, 500);
  const afterPhotoDataUrl =
    typeof req.body?.afterPhotoDataUrl === 'string' && req.body.afterPhotoDataUrl
      ? req.body.afterPhotoDataUrl
      : undefined;

  if (!isValidStatus(status)) {
    res.status(400).json({ error: 'Invalid status value.' });
    return;
  }
  const allowedNext = ALLOWED_STATUS_TRANSITIONS[existing.status];
  if (!allowedNext.includes(status)) {
    res.status(400).json({
      error: `Cannot move status backward from ${existing.status} to ${status}.`,
    });
    return;
  }
  if (afterPhotoDataUrl) {
    if (!isValidDataUrlImage(afterPhotoDataUrl)) {
      res.status(400).json({ error: 'After photo must be a valid JPEG, PNG, or WebP image.' });
      return;
    }
    if (estimateDataUrlBytes(afterPhotoDataUrl) > MAX_PHOTO_BYTES) {
      res.status(400).json({ error: 'After photo must be compressed under 500 KB.' });
      return;
    }
  }

  try {
    const updated = adminUpdateIssue(req.params.id, {
      status,
      note,
      afterPhotoDataUrl,
    });
    if (!updated) {
      res.status(404).json({ error: 'Complaint not found.' });
      return;
    }
    res.json({ issue: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Unable to update issue.';
    res.status(400).json({ error: msg });
  }
});

async function startServer(): Promise<void> {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CivicLens server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CivicLens server:', err);
  process.exit(1);
});
