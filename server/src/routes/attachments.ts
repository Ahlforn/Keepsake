import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import { prisma } from '../lib/prisma.js';
import { requireAuth, type AuthedRequest } from '../middleware/auth.js';

const router = Router();
router.use(requireAuth);

export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// MIME → safe extension map derived from magic-byte detection
const ALLOWED: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/gif': '.gif',
  'image/webp': '.webp',
};

function detectImageType(buf: Buffer): { mime: string; ext: string } | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mime: 'image/jpeg', ext: '.jpg' };
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return { mime: 'image/png', ext: '.png' };
  // GIF: 47 49 46
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46) return { mime: 'image/gif', ext: '.gif' };
  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) return { mime: 'image/webp', ext: '.webp' };
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

router.post('/:noteId', upload.single('file'), async (req: AuthedRequest, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file' });

  const detected = detectImageType(req.file.buffer);
  if (!detected) return res.status(400).json({ error: 'Only image uploads allowed' });

  const note = await prisma.note.findFirst({
    where: { id: req.params.noteId, userId: req.userId! },
  });
  if (!note) return res.status(404).json({ error: 'Note not found' });

  const filename = `${randomUUID()}${detected.ext}`;
  const filePath = path.join(UPLOAD_DIR, filename);
  await fs.promises.writeFile(filePath, req.file.buffer);

  const attachment = await prisma.attachment.create({
    data: {
      noteId: note.id,
      filename: path.basename(req.file.originalname),
      mimeType: detected.mime,
      url: `/uploads/${filename}`,
    },
  });
  res.status(201).json(attachment);
});

router.delete('/:id', async (req: AuthedRequest, res) => {
  const attachment = await prisma.attachment.findFirst({
    where: { id: req.params.id, note: { userId: req.userId! } },
  });
  if (!attachment) return res.status(404).json({ error: 'Not found' });
  const filePath = path.join(UPLOAD_DIR, path.basename(attachment.url));
  if (filePath.startsWith(UPLOAD_DIR + path.sep)) {
    fs.unlink(filePath, () => {});
  }
  await prisma.attachment.delete({ where: { id: attachment.id } });
  res.status(204).end();
});

// Authenticated file-serving handler — mounted at /uploads in index.ts
export async function serveUpload(req: AuthedRequest, res: import('express').Response) {
  const filename = req.params.filename;
  const attachment = await prisma.attachment.findFirst({
    where: { url: `/uploads/${filename}`, note: { userId: req.userId! } },
  });
  if (!attachment) return res.status(404).end();

  const filePath = path.join(UPLOAD_DIR, filename);
  if (!filePath.startsWith(UPLOAD_DIR + path.sep)) return res.status(400).end();

  res.setHeader('Content-Type', attachment.mimeType);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('Cache-Control', 'private, max-age=86400');
  res.sendFile(filePath);
}

export default router;
