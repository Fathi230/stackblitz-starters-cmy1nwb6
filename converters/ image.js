// converters/image.js
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');

const imageMagicFallback = (inPath, outPath) => {
  return new Promise((resolve, reject) => {
    exec(`magick "${inPath}" "${outPath}"`, (err, stdout, stderr) => {
      if (err) return reject(err);
      resolve(outPath);
    });
  });
};

async function convertImage(files, targetFormat) {
  const converted = [];
  for (const f of files) {
    const ext = targetFormat.toLowerCase();
    const out = path.join('converted', `${path.parse(f.originalname).name}-${Date.now()}.${ext}`);
    try {
      // Sharp supports many formats; but for some conversions (to svg or apng/heic) we can fallback to ImageMagick
      if (['svg'].includes(ext)) {
        // Convert raster -> svg via ImageMagick's vectorization isn't ideal (tracing) — fallback:
        await imageMagicFallback(f.path, out);
      } else {
        await sharp(f.path)
          .toFormat(ext === 'jpg' ? 'jpeg' : ext)
          .toFile(out)
          .catch(async err => {
            // try ImageMagick fallback
            await imageMagicFallback(f.path, out);
          });
      }
      try { fs.unlinkSync(f.path); } catch(e){}
      converted.push(out);
    } catch (err) {
      try { if (fs.existsSync(out)) fs.unlinkSync(out); } catch(e){}
      throw err;
    }
  }
  return converted;
}

module.exports = { convertImage };

