// converters/document.js
const { exec } = require('child_process');
const path = require('path');
const fs = require('fs');
const util = require('util');
const execP = util.promisify(exec);

// helper to run command and fail properly
async function runCmd(cmd) {
  const { stdout, stderr } = await execP(cmd);
  return { stdout, stderr };
}

function getOut(originalName, targetExt) {
  return path.join('converted', `${path.parse(originalName).name}-${Date.now()}.${targetExt}`);
}

async function convertWithLibreoffice(inputPath, outputDir, targetFormat) {
  // LibreOffice accepts formats like pdf, docx etc.
  // Example: libreoffice --headless --convert-to pdf --outdir converted file.docx
  await runCmd(`libreoffice --headless --convert-to ${targetFormat} --outdir "${outputDir}" "${inputPath}"`);
}

async function pdfToImages(pdfPath, outPattern) {
  // Use python pdf2image or ImageMagick convert
  // We'll call python -c snippet that uses pdf2image
  // pdf2image requires poppler-utils (system) installed on many systems
  const script = `
from pdf2image import convert_from_path
pages = convert_from_path("${pdfPath}")
for i, p in enumerate(pages):
    p.save("${outPattern}".replace("%d", str(i)), "JPEG")
`;
  const tmp = path.join('converted','pdf_to_images_' + Date.now() + '.py');
  fs.writeFileSync(tmp, script);
  try {
    await runCmd(`python3 "${tmp}"`);
  } finally {
    try { fs.unlinkSync(tmp); } catch(e){}
  }
}

async function convertDocument(files, targetFormat) {
  const converted = [];
  for (const f of files) {
    try {
      const lower = targetFormat.toLowerCase();
      if (['pdf','doc','docx','ppt','pptx','odt','xls','xlsx'].includes(lower)) {
        // LibreOffice handles these conversions
        await convertWithLibreoffice(f.path, path.join(process.cwd(), 'converted'), lower);
        // LibreOffice will create the output file with same name and target extension
        // Move the generated file to a timestamped name
        const generated = path.join('converted', `${path.parse(f.originalname).name}.${lower}`);
        const dest = getOut(f.originalname, lower);
        if (fs.existsSync(generated)) {
          fs.renameSync(generated, dest);
          converted.push(dest);
        } else {
          // maybe libreoffice output includes different extension; try scanning converted/
          const matches = fs.readdirSync('converted').filter(n => n.startsWith(path.parse(f.originalname).name) && n.endsWith(`.${lower}`));
          if (matches.length) {
            const found = path.join('converted', matches[0]);
            const newp = getOut(f.originalname, lower);
            fs.renameSync(found, newp);
            converted.push(newp);
          } else {
            throw new Error('LibreOffice conversion produced no output');
          }
        }
      } else if (lower === 'jpg' || lower === 'jpeg' || lower === 'png') {
        // Convert PDF or image -> JPG/PNG using python (pdf2image) or ImageMagick
        // If input is PDF convert pages -> images and return first page
        if (f.mimetype === 'application/pdf' || path.extname(f.originalname).toLowerCase() === '.pdf') {
          // use ImageMagick convert pdf[0] to image
          const out = getOut(f.originalname, lower);
          await runCmd(`magick "${f.path}[0]" "${out}"`);
          converted.push(out);
        } else {
          // raster to raster
          const out = getOut(f.originalname, lower);
          await runCmd(`magick "${f.path}" "${out}"`);
          converted.push(out);
        }
      } else if (lower === 'epub' || lower === 'mobi' || lower === 'azw3') {
        // Ebook conversions: use libreoffice or ebook-convert (Calibre) if installed
        // We'll try libreoffice first (some formats supported), otherwise error
        await convertWithLibreoffice(f.path, path.join(process.cwd(), 'converted'), lower);
        const generated = path.join('converted', `${path.parse(f.originalname).name}.${lower}`);
        const dest = getOut(f.originalname, lower);
        if (fs.existsSync(generated)) {
          fs.renameSync(generated, dest);
          converted.push(dest);
        } else {
          throw new Error('Ebook conversion failed: tool not installed or unsupported format');
        }
      } else if (lower === 'pdf-from-heic' || lower === 'pdf') {
        // HEIC -> PDF using ImageMagick (magick)
        const out = getOut(f.originalname, 'pdf');
        await runCmd(`magick "${f.path}" "${out}"`);
        converted.push(out);
      } else if (lower === 'jpg-to-pdf' || (lower === 'pdf' && (path.extname(f.originalname).toLowerCase() === '.jpg' || path.extname(f.originalname).toLowerCase() === '.jpeg'))) {
        // jpg -> pdf using img2pdf (python)
        const out = getOut(f.originalname, 'pdf');
        await runCmd(`python3 -c "import img2pdf; open('${out}','wb').write(img2pdf.convert('${f.path}'))"`);
        converted.push(out);
      } else {
        throw new Error('Unsupported document target format: ' + targetFormat);
      }
      // remove uploaded file
      try { fs.unlinkSync(f.path); } catch(e){}
    } catch (err) {
      // cleanup partials
      throw err;
    }
  }
  return converted;
}

module.exports = { convertDocument };

