// converters/archive.js
const archiver = require('archiver');
const path = require('path');
const fs = require('fs');
const { exec } = require('child_process');

function zipFiles(files, zipPath) {
  return new Promise((resolve, reject) => {
    const output = fs.createWriteStream(zipPath);
    const archive = archiver('zip', { zlib: { level: 9 } });
    output.on('close', () => resolve(zipPath));
    archive.on('error', err => reject(err));
    archive.pipe(output);
    files.forEach(f => archive.file(f, { name: path.basename(f) }));
    archive.finalize();
  });
}

async function convertArchive(inputs, targetFormat, zipOnly = false) {
  // If inputs are uploaded file objects (with path) convert them; if they are already converted paths, use them
  // We allow two modes:
  //  - zipOnly == true : zip given file paths and return zipPath
  //  - else: try to convert archives (rar, 7z) -> zip (using 7z)
  const converted = [];
  if (zipOnly) {
    const zipPath = path.join('converted', `archive_${Date.now()}.zip`);
    await zipFiles(inputs, zipPath);
    return { zipPath };
  }

  // inputs may be multer files
  for (const i of inputs) {
    const inPath = i.path || i;
    const ext = path.extname(inPath).toLowerCase();
    if (['.zip'].includes(ext)) {
      converted.push(inPath);
      continue;
    }
    // For rar/7z convert to zip using 7z
    if (['.rar', '.7z'].includes(ext)) {
      const out = path.join('converted', `${path.parse(inPath).name}-${Date.now()}.zip`);
      await new Promise((resolve, reject) => {
        exec(`7za x "${inPath}" -o"./converted/tmp_${Date.now()}"`, (err) => {
          if (err) return reject(err);
          // rezip directory
          exec(`cd converted && zip -r "${out}" "./tmp_${Date.now()}"`, (err2) => {
            // cleanup
            exec(`rm -rf "./converted/tmp_${Date.now()}"`, ()=>{});
            if (err2) return reject(err2);
            resolve();
          });
        });
      });
      converted.push(out);
    } else {
      converted.push(inPath);
    }
  }
  return converted;
}

module.exports = { convertArchive };

