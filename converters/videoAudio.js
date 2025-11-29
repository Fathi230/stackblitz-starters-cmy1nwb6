// converters/videoAudio.js
const ffmpeg = require('fluent-ffmpeg');
const path = require('path');
const fs = require('fs');

function getSafeOut(originalName, targetFormat) {
  const base = path.parse(originalName).name;
  const out = path.join('converted', `${base}-${Date.now()}.${targetFormat}`);
  return out;
}

function runFF(inPath, outPath, ffArgs = []) {
  return new Promise((resolve, reject) => {
    const proc = ffmpeg(inPath)
      .outputOptions(ffArgs)
      .on('end', () => resolve(outPath))
      .on('error', (err) => reject(err))
      .save(outPath);
  });
}

async function convertVideoAudio(files, targetFormat) {
  const converted = [];
  for (const f of files) {
    const out = getSafeOut(f.originalname, targetFormat);
    // handle common conversions with sensible defaults
    // If audio target (mp3, ogg, wav) - extract audio
    const audioTargets = ['mp3', 'ogg', 'wav', 'aac', 'flac', 'm4a'];
    const videoTargets = ['mp4', 'mov', 'webm', 'avi', 'mkv', 'gif', 'apng'];

    try {
      if (audioTargets.includes(targetFormat.toLowerCase())) {
        // Extract audio & encode
        await runFF(f.path, out, ['-vn', '-acodec', targetFormat === 'mp3' ? 'libmp3lame' : 'copy']);
      } else if (targetFormat.toLowerCase() === 'gif') {
        // create GIF from video: good quality palette steps
        const palette = out.replace(/\.gif$/, '-palette.png');
        // palettegen + paletteuse approach
        await new Promise((resolve, reject) => {
          ffmpeg(f.path)
            .complexFilter([
              '[0:v] fps=10,scale=640:-1:flags=lanczos,palettegen'
            ])
            .output(palette)
            .on('end', resolve)
            .on('error', reject)
            .run();
        });
        await new Promise((resolve, reject) => {
          ffmpeg(f.path)
            .complexFilter([
              '[0:v] fps=10,scale=640:-1:flags=lanczos [v]; [v][1:v] paletteuse'
            ])
            .addInput(palette)
            .outputOptions('-gifflags', '+transdiff')
            .output(out)
            .on('end', () => { try { fs.unlinkSync(palette); } catch(e){}; resolve(); })
            .on('error', reject)
            .run();
        });
      } else {
        // Generic convert (video->video or audio->audio)
        await runFF(f.path, out);
      }
      // remove upload file after convert
      try { fs.unlinkSync(f.path); } catch(e){}
      converted.push(out);
    } catch (e) {
      // clean partial outputs and rethrow
      try { if (fs.existsSync(out)) fs.unlinkSync(out); } catch(e){}
      throw e;
    }
  }
  return converted;
}

module.exports = { convertVideoAudio };

