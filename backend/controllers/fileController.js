const pool = require('../config/db');
const fs = require('fs/promises');
const path = require('path');
const { parsePositiveInt, validateTextField } = require('../utils/validators');
const { getTripWithRole } = require('../utils/tripHelpers');
const { MIME_TO_FILE_META, MAX_FILE_SIZE_BYTES } = require('../middleware/uploadMiddleware');

const FILE_TYPE_TO_MIME = {
  PDF: 'application/pdf',
  JPG: 'image/jpeg',
  PNG: 'image/png',
};

// dekodowanie polskich znaków w nazwie pliku przesłanej przez bib multer
const normalizeFileName = (rawName) => {
  let decoded = rawName;
  const isLatin1Bytes = [...rawName].every((ch) => ch.charCodeAt(0) <= 255);
  if (isLatin1Bytes) {
    const candidate = Buffer.from(rawName, 'latin1').toString('utf8');
    if (!candidate.includes('\uFFFD')) {
      decoded = candidate;
    }
  }
  return decoded.replace(/[\r\n\0]/g, '').trim();
};

// weryfikacja sygnatury binarnej pliku (magic bytes) dla PDF, JPG i PNG
const hasValidFileSignature = async (filePath, expectedType) => {
  let handle;
  try {
    handle = await fs.open(filePath, 'r');
    const buffer = Buffer.alloc(8);
    const { bytesRead } = await handle.read(buffer, 0, 8, 0);

    if (expectedType === 'PDF') {
      return bytesRead >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    }
    if (expectedType === 'JPG') {
      return bytesRead >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (expectedType === 'PNG') {
      const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
      return bytesRead === 8 && pngSig.every((byte, idx) => buffer[idx] === byte);
    }
    return false;
  } catch {
    return false;
  } finally {
    if (handle) await handle.close();
  }
};

// usunięcie przesłanych plików z dysku w razie błędu walidacji lub transakcji
const cleanupUploadedFiles = async (files = []) => {
  if (files.length === 0) return;
  await Promise.allSettled(files.map((f) => fs.unlink(f.path)));
};

// middleware weryfikujący członkostwo w wyjeździe przed zapisem plików przez multer
exports.verifyTripMembership = async (req, res, next) => {
  const tripId = parsePositiveInt(req.params.tripId);
  const userId = req.user.id;

  if (!tripId) {
    return res.status(400).json({ error: 'Nieprawidłowy identyfikator wyjazdu.' });
  }

  try {
    const trip = await getTripWithRole(tripId, userId);

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wyjazdu.' });
    }
    if (!trip.my_role) {
      return res.status(403).json({ error: 'Nie masz dostępu do tego wyjazdu.' });
    }

    req.tripRole = trip.my_role;
    return next();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Błąd serwera podczas weryfikacji dostępu do wyjazdu.' });
  }
};

// POBRANIE LISTY PLIKÓW WYJAZDU 
// GET /api/trips/:tripId/files?category=DOCUMENT|PHOTO&plan_item_id=12
exports.getTripFiles = async (req, res) => {
  const tripId = parsePositiveInt(req.params.tripId);
  const userId = req.user.id;
  const { category, plan_item_id } = req.query;

  if (!tripId) {
    return res.status(400).json({ error: 'Nieprawidłowy identyfikator wyjazdu.' });
  }

  if (category !== undefined && category !== 'DOCUMENT' && category !== 'PHOTO') {
    return res.status(400).json({
      error: 'Nieprawidłowa kategoria pliku. Dozwolone wartości: DOCUMENT lub PHOTO.',
    });
  }

  let parsedPlanItemId = null;
  if (plan_item_id !== undefined && plan_item_id !== '') {
    parsedPlanItemId = parsePositiveInt(plan_item_id);
    if (!parsedPlanItemId) {
      return res.status(400).json({ error: 'Nieprawidłowy identyfikator punktu harmonogramu.' });
    }
  }

  try {
    const trip = await getTripWithRole(tripId, userId);

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wyjazdu.' });
    }
    if (!trip.my_role) {
      return res.status(403).json({ error: 'Nie masz dostępu do tego wyjazdu.' });
    }

    const params = [tripId];
    const filters = [];

    if (category) {
      params.push(category);
      filters.push(`f.category = $${params.length}`);
    }
    if (parsedPlanItemId) {
      params.push(parsedPlanItemId);
      filters.push(`f.plan_item_id = $${params.length}`);
    }

    const extraWhere = filters.length > 0 ? `AND ${filters.join(' AND ')}` : '';

    const filesResult = await pool.query(
      `SELECT
         f.id,
         f.trip_id,
         f.uploaded_by_user_id,
         u.display_name AS uploaded_by_name,
         u.email AS uploaded_by_email,
         f.plan_item_id,
         pi.title AS plan_item_title,
         pi.date AS plan_item_date,
         f.file_name,
         f.file_type,
         f.size_bytes,
         f.category,
         f.uploaded_at
       FROM files f
       LEFT JOIN users u ON f.uploaded_by_user_id = u.id
       LEFT JOIN plan_items pi ON f.plan_item_id = pi.id
       WHERE f.trip_id = $1 ${extraWhere}
       ORDER BY f.uploaded_at DESC, f.id DESC`,
      params
    );

    const files = filesResult.rows;

    res.status(200).json({
      my_role: trip.my_role,
      files,
      documents: files.filter((f) => f.category === 'DOCUMENT'),
      photos: files.filter((f) => f.category === 'PHOTO'),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas pobierania listy plików.' });
  }
};

// DODANIE PLIKÓW (DOKUMENTÓW LUB ZDJĘĆ DO GALERII)
// POST /api/trips/:tripId/files
exports.uploadTripFiles = async (req, res) => {
  const tripId = parsePositiveInt(req.params.tripId);
  const userId = req.user.id;
  const uploadedFiles = req.files || [];

  if (uploadedFiles.length === 0) {
    return res.status(400).json({ error: 'Wybierz co najmniej jeden plik do przesłania.' });
  }

  const requestedCategory = req.body?.category;
  if (
    requestedCategory !== undefined &&
    requestedCategory !== '' &&
    requestedCategory !== 'DOCUMENT' &&
    requestedCategory !== 'PHOTO'
  ) {
    await cleanupUploadedFiles(uploadedFiles);
    return res.status(400).json({
      error: 'Nieprawidłowa kategoria pliku. Dozwolone wartości: DOCUMENT lub PHOTO.',
    });
  }

  // walidacja opcjonalnego powiązania z punktem harmonogramu (plan_item_id)
  let normalizedPlanItemId = null;
  let linkedPlanItem = null;
  const rawPlanItemId = req.body?.plan_item_id;

  if (rawPlanItemId !== undefined && rawPlanItemId !== null && rawPlanItemId !== '') {
    normalizedPlanItemId = parsePositiveInt(rawPlanItemId);
    if (!normalizedPlanItemId) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(400).json({ error: 'Nieprawidłowy identyfikator punktu harmonogramu.' });
    }

    const planCheck = await pool.query(
      'SELECT id, title, date FROM plan_items WHERE id = $1 AND trip_id = $2',
      [normalizedPlanItemId, tripId]
    );
    if (planCheck.rows.length === 0) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(404).json({
        error: 'Nie znaleziono wskazanego punktu harmonogramu w tym wyjeździe.',
      });
    }
    linkedPlanItem = planCheck.rows[0];
  }

  // walidacja nazwy, rozmiaru, kategorii oraz sygnatury binarnej każdego pliku
  const preparedFiles = [];
  for (const file of uploadedFiles) {
    if (file.size <= 0 || file.size > MAX_FILE_SIZE_BYTES) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(400).json({
        error: 'Rozmiar pliku musi być większy niż 0 B i nie przekraczać 10 MB.',
      });
    }

    const decodedName = normalizeFileName(file.originalname);
    const nameCheck = validateTextField(decodedName, {
      requiredMsg: 'Nazwa pliku jest wymagana.',
      maxLength: 255,
      maxLengthMsg: 'Nazwa pliku może mieć maksymalnie 255 znaków.',
      xssMsg: 'Nazwa pliku nie może zawierać niebezpiecznego kodu HTML ani skryptów.',
    });
    if (nameCheck.error) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(400).json({ error: nameCheck.error });
    }

    const meta = MIME_TO_FILE_META[file.mimetype];
    if (!meta) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(400).json({
        error: 'Niedozwolony format pliku. Akceptowane są wyłącznie pliki PDF, JPG oraz PNG.',
      });
    }

    if (requestedCategory && requestedCategory !== meta.category) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(400).json({
        error:
          requestedCategory === 'PHOTO'
            ? 'Do galerii zdjęć można dodawać wyłącznie pliki JPG oraz PNG.'
            : 'W sekcji dokumentów można dodawać wyłącznie pliki PDF.',
      });
    }

    const isSignatureValid = await hasValidFileSignature(file.path, meta.fileType);
    if (!isSignatureValid) {
      await cleanupUploadedFiles(uploadedFiles);
      return res.status(400).json({
        error: `Zawartość pliku "${nameCheck.value}" nie odpowiada deklarowanemu formatowi ${meta.fileType}.`,
      });
    }

    preparedFiles.push({
      file_name: nameCheck.value,
      file_type: meta.fileType,
      size_bytes: file.size,
      path: file.path,
      category: meta.category,
    });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const insertedRecords = [];
    for (const item of preparedFiles) {
      const insertResult = await client.query(
        `INSERT INTO files (
           trip_id, uploaded_by_user_id, plan_item_id,
           file_name, file_type, size_bytes, path, category
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING
           id, trip_id, uploaded_by_user_id, plan_item_id,
           file_name, file_type, size_bytes, category, uploaded_at`,
        [
          tripId,
          userId,
          normalizedPlanItemId,
          item.file_name,
          item.file_type,
          item.size_bytes,
          item.path,
          item.category,
        ]
      );

      insertedRecords.push({
        ...insertResult.rows[0],
        uploaded_by_name: req.user.display_name || null,
        uploaded_by_email: req.user.email || null,
        plan_item_title: linkedPlanItem?.title || null,
        plan_item_date: linkedPlanItem?.date || null,
      });
    }

    await client.query('COMMIT');

    res.status(201).json({
      message:
        insertedRecords.length === 1
          ? 'Plik został przesłany.'
          : `Przesłano plików: ${insertedRecords.length}.`,
      files: insertedRecords,
    });
  } catch (err) {
    await client.query('ROLLBACK');
    await cleanupUploadedFiles(uploadedFiles);
    if (err.code === '23514') {
      return res.status(400).json({ error: 'Plik nie spełnia wymagań formatu lub rozmiaru.' });
    }
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas zapisywania plików.' });
  } finally {
    client.release();
  }
};

// AKTUALIZACJA POWIĄZANIA Z PUNKTEM HARMONOGRAMU LUB NAZWY PLIKU
// PATCH /api/trips/:tripId/files/:fileId
exports.updateTripFile = async (req, res) => {
  const tripId = parsePositiveInt(req.params.tripId);
  const fileId = parsePositiveInt(req.params.fileId);
  const userId = req.user.id;

  if (!tripId || !fileId) {
    return res.status(400).json({ error: 'Nieprawidłowy identyfikator wyjazdu lub pliku.' });
  }

  try {
    const trip = await getTripWithRole(tripId, userId);

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wyjazdu.' });
    }
    if (!trip.my_role) {
      return res.status(403).json({ error: 'Nie masz dostępu do tego wyjazdu.' });
    }

    const existingResult = await pool.query(
      `SELECT id, uploaded_by_user_id, plan_item_id, file_name
       FROM files
       WHERE id = $1 AND trip_id = $2`,
      [fileId, tripId]
    );

    if (existingResult.rows.length === 0) {
      return res.status(404).json({ error: 'Nie znaleziono pliku w tym wyjeździe.' });
    }

    const current = existingResult.rows[0];

    if (current.uploaded_by_user_id !== userId && trip.my_role !== 'ORGANIZER') {
      return res.status(403).json({
        error: 'Tylko autor pliku lub organizator wyjazdu może edytować jego dane.',
      });
    }

    let nextFileName = current.file_name;
    if (req.body.file_name !== undefined) {
      const nameCheck = validateTextField(req.body.file_name, {
        requiredMsg: 'Nazwa pliku jest wymagana.',
        maxLength: 255,
        maxLengthMsg: 'Nazwa pliku może mieć maksymalnie 255 znaków.',
        xssMsg: 'Nazwa pliku nie może zawierać niebezpiecznego kodu HTML ani skryptów.',
      });
      if (nameCheck.error) {
        return res.status(400).json({ error: nameCheck.error });
      }
      nextFileName = nameCheck.value;
    }

    let nextPlanItemId = current.plan_item_id;
    if (req.body.plan_item_id !== undefined) {
      if (req.body.plan_item_id === null || req.body.plan_item_id === '') {
        nextPlanItemId = null;
      } else {
        const parsedPlanId = parsePositiveInt(req.body.plan_item_id);
        if (!parsedPlanId) {
          return res.status(400).json({ error: 'Nieprawidłowy identyfikator punktu harmonogramu.' });
        }
        const planCheck = await pool.query(
          'SELECT id FROM plan_items WHERE id = $1 AND trip_id = $2',
          [parsedPlanId, tripId]
        );
        if (planCheck.rows.length === 0) {
          return res.status(404).json({
            error: 'Nie znaleziono wskazanego punktu harmonogramu w tym wyjeździe.',
          });
        }
        nextPlanItemId = parsedPlanId;
      }
    }

    await pool.query(
      `UPDATE files
       SET file_name = $1, plan_item_id = $2
       WHERE id = $3 AND trip_id = $4`,
      [nextFileName, nextPlanItemId, fileId, tripId]
    );

    const updatedResult = await pool.query(
      `SELECT
         f.id,
         f.trip_id,
         f.uploaded_by_user_id,
         u.display_name AS uploaded_by_name,
         u.email AS uploaded_by_email,
         f.plan_item_id,
         pi.title AS plan_item_title,
         pi.date AS plan_item_date,
         f.file_name,
         f.file_type,
         f.size_bytes,
         f.category,
         f.uploaded_at
       FROM files f
       LEFT JOIN users u ON f.uploaded_by_user_id = u.id
       LEFT JOIN plan_items pi ON f.plan_item_id = pi.id
       WHERE f.id = $1 AND f.trip_id = $2`,
      [fileId, tripId]
    );

    res.status(200).json({
      message: 'Dane pliku zostały zaktualizowane.',
      file: updatedResult.rows[0],
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas aktualizacji pliku.' });
  }
};

// POBIERANIE LUB PODGLĄD PLIKU
// GET /api/trips/:tripId/files/:fileId/download?inline=true
exports.downloadTripFile = async (req, res) => {
  const tripId = parsePositiveInt(req.params.tripId);
  const fileId = parsePositiveInt(req.params.fileId);
  const userId = req.user.id;

  if (!tripId || !fileId) {
    return res.status(400).json({ error: 'Nieprawidłowy identyfikator wyjazdu lub pliku.' });
  }

  try {
    const trip = await getTripWithRole(tripId, userId);

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wyjazdu.' });
    }
    if (!trip.my_role) {
      return res.status(403).json({ error: 'Nie masz dostępu do tego wyjazdu.' });
    }

    const fileResult = await pool.query(
      `SELECT id, file_name, file_type, path
       FROM files
       WHERE id = $1 AND trip_id = $2`,
      [fileId, tripId]
    );

    if (fileResult.rows.length === 0) {
      return res.status(404).json({ error: 'Nie znaleziono pliku w tym wyjeździe.' });
    }

    const file = fileResult.rows[0];
    const absolutePath = path.resolve(file.path);

    try {
      await fs.access(absolutePath);
    } catch {
      return res.status(404).json({ error: 'Plik nie istnieje na dysku serwera.' });
    }

    const mimeType = FILE_TYPE_TO_MIME[file.file_type] || 'application/octet-stream';
    res.setHeader('Content-Type', mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (req.query.inline === 'true' || req.query.inline === '1') {
      res.setHeader(
        'Content-Disposition',
        `inline; filename*=UTF-8''${encodeURIComponent(file.file_name)}`
      );
      return res.sendFile(absolutePath);
    }

    return res.download(absolutePath, file.file_name);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas pobierania pliku.' });
  }
};

// USUNIĘCIE PLIKU Z BAZY ORAZ Z DYSKU SERWERA
// DELETE /api/trips/:tripId/files/:fileId
exports.deleteTripFile = async (req, res) => {
  const tripId = parsePositiveInt(req.params.tripId);
  const fileId = parsePositiveInt(req.params.fileId);
  const userId = req.user.id;

  if (!tripId || !fileId) {
    return res.status(400).json({ error: 'Nieprawidłowy identyfikator wyjazdu lub pliku.' });
  }

  try {
    const trip = await getTripWithRole(tripId, userId);

    if (!trip) {
      return res.status(404).json({ error: 'Nie znaleziono wyjazdu.' });
    }
    if (!trip.my_role) {
      return res.status(403).json({ error: 'Nie masz dostępu do tego wyjazdu.' });
    }

    const fileResult = await pool.query(
      `SELECT id, uploaded_by_user_id, path
       FROM files
       WHERE id = $1 AND trip_id = $2`,
      [fileId, tripId]
    );

    if (fileResult.rows.length === 0) {
      return res.status(404).json({ error: 'Nie znaleziono pliku w tym wyjeździe.' });
    }

    const file = fileResult.rows[0];

    if (file.uploaded_by_user_id !== userId && trip.my_role !== 'ORGANIZER') {
      return res.status(403).json({
        error: 'Tylko autor pliku lub organizator wyjazdu może go usunąć.',
      });
    }

    await pool.query(
      'DELETE FROM files WHERE id = $1 AND trip_id = $2',
      [fileId, tripId]
    );

    await fs.unlink(file.path).catch(() => {});

    res.status(200).json({
      message: 'Plik został usunięty.',
      deletedId: fileId,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Błąd serwera podczas usuwania pliku.' });
  }
};