import { Hono } from 'hono';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

const uploadRoutes = new Hono();

const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB máximo por archivo

const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.doc',
  '.docx',
]);

uploadRoutes.post('/', async (c) => {
  try {
    const body = await c.req.parseBody();
    const file = body['file'];

    if (!file || typeof file === 'string') {
      return c.json({ error: 'No se ha proporcionado un archivo válido' }, 400);
    }

    // 1. Validar tamaño máximo (5 MB)
    if (file.size > MAX_FILE_SIZE_BYTES) {
      return c.json(
        {
          error: 'El archivo excede el tamaño máximo permitido de 5 MB',
          max_size_mb: 5,
          received_size_mb: Number((file.size / (1024 * 1024)).toFixed(2)),
        },
        413
      );
    }

    // 2. Validar extensión y MIME type contra lista blanca
    const originalName = path.basename(file.name || 'documento.pdf');
    const ext = path.extname(originalName).toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext)) {
      return c.json(
        {
          error: `Tipo de archivo no permitido (${ext || 'sin extensión'}). Solo se permiten PDF, imágenes (JPG, PNG, WEBP) y documentos Word (DOC, DOCX).`,
        },
        400
      );
    }

    if (file.type && !ALLOWED_MIME_TYPES.has(file.type) && file.type !== 'application/octet-stream') {
      return c.json(
        {
          error: `Formato MIME no permitido (${file.type}). Solo se aceptan documentos PDF, Word o imágenes.`,
        },
        400
      );
    }

    const cleanBaseName = originalName.replace(/[^a-zA-Z0-9._-]/g, '_');
    const uniquePrefix = crypto.randomUUID().slice(0, 8);
    const filename = `${Date.now()}-${uniquePrefix}-${cleanBaseName}`;
    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const mimeType = file.type || (ext === '.pdf' ? 'application/pdf' : 'image/png');

    // En Vercel Serverless el sistema de archivos /var/task es de solo lectura (EROFS).
    // Se codifica en Data URL persistente (soportado por PostgreSQL TEXT y DocumentPreviewModal)
    const safeEncodedName = encodeURIComponent(originalName);
    if (process.env.VERCEL) {
      const dataUrl = `data:${mimeType};name=${safeEncodedName};base64,${buffer.toString('base64')}`;
      return c.json({
        url: dataUrl,
        filename: originalName,
        savedAs: filename,
        size: file.size,
        mimeType,
      });
    }

    try {
      const uploadDir = path.resolve(process.cwd(), 'uploads');
      if (!fs.existsSync(uploadDir)) {
        fs.mkdirSync(uploadDir, { recursive: true });
      }
      const filePath = path.join(uploadDir, filename);
      await fs.promises.writeFile(filePath, buffer);

      const baseUrl = process.env.API_BASE_URL || 'http://localhost:3000';
      const fileUrl = `${baseUrl}/uploads/${filename}`;

      return c.json({
        url: fileUrl,
        filename: originalName,
        savedAs: filename,
        size: file.size,
        mimeType,
      });
    } catch {
      // Fallback seguro si el entorno tiene sistema de archivos restringido
      const dataUrl = `data:${mimeType};name=${safeEncodedName};base64,${buffer.toString('base64')}`;
      return c.json({
        url: dataUrl,
        filename: originalName,
        savedAs: filename,
        size: file.size,
        mimeType,
      });
    }
  } catch (error) {
    console.error('Error al subir archivo:', error);
    return c.json({ error: 'Error al procesar la subida del archivo' }, 500);
  }
});

export default uploadRoutes;
