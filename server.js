// server.js
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const cors = require('cors');

const { convertVideoAudio } = require('./converters/videoAudio');
const { convertImage } = require('./converters/image');
const { convertDocument } = require('./converters/document');
const { convertArchive } = require('./converters/archive');
const { convertUnitTime } = require('./converters/unitTime');

const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Ensure folders exist
['uploads', 'converted'].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir);
});

// Multer config (tweak limits as required)
const upload = multer({
  dest: path.join(__dirname, 'uploads'),
  limits: {
    fileSize: 1024 * 1024 * 1024 // 1 GB max; adjust to your needs
  }
});

function cleanupFiles(paths = []) {
  for (const p of paths) {
    try { if (fs.existsSync(p)) fs.unlinkSync(p); } catch(e) { console.warn('cleanup fail', p, e.message); }
  }
}

// Unified convert endpoint
app.post('/api/convert', upload.array('files'), async (req, res) => {
  try {
    const { targetFormat, conversionType } = req.body;
    const files = req.files || [];

    if (!targetFormat || !conversionType) {
      cleanupFiles(files.map(f => f.path));
      return res.status(400).json({ error: 'targetFormat and conversionType are required' });
    }
    if (!files.length) {
      return res.status(400).json({ error: 'No files uploaded' });
    }

    let convertedPaths = [];
    switch (conversionType) {
      case 'video':
      case 'audio':
        convertedPaths = await convertVideoAudio(files, targetFormat);
        break;
      case 'image':
        convertedPaths = await convertImage(files, targetFormat);
        break;
      case 'document':
      case 'pdf':
        convertedPaths = await convertDocument(files, targetFormat);
        break;
      case 'archive':
        convertedPaths = await convertArchive(files, targetFormat);
        break;
      case 'unit':
      case 'time':
        convertedPaths = await convertUnitTime(files, targetFormat, req.body);
        break;
      default:
        cleanupFiles(files.map(f => f.path));
        return res.status(400).json({ error: 'Unsupported conversionType' });
    }

    // If single output -> stream download; If multiple -> zip
    if (convertedPaths.length === 1) {
      const out = convertedPaths[0];
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(out)}"`);
      const stream = fs.createReadStream(out);
      stream.on('end', () => { cleanupFiles([out]); });
      stream.pipe(res);
    } else {
      const { zipPath } = await convertArchive(convertedPaths, 'zip', true);
      res.setHeader('Content-Disposition', `attachment; filename="converted_files.zip"`);
      const stream = fs.createReadStream(zipPath);
      stream.on('end', () => {
        cleanupFiles([zipPath, ...convertedPaths]);
      });
      stream.pipe(res);
    }
  } catch (err) {
    console.error('Conversion error', err);
    res.status(500).json({ error: 'Conversion failed', details: err.message });
  }
});

app.get('/', (req, res) => res.json({ status: 'ok' }));

app.listen(PORT, () => console.log(`Backend listening on port ${PORT}`));

