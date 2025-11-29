// converters/unitTime.js
// This module expects that user will upload a small JSON file or send values in body.
// For simplicity we will support two modes:
// - If a file with JSON is uploaded: parse it and convert
// - If query/body contains "value" and "from" and "to" -> do conversion

const fs = require('fs');

function convertUnits(value, from, to) {
  // Minimal example; extend as needed or use packages like 'convert-units'
  const cu = require('convert-units');
  try {
    return cu(value).from(from).to(to);
  } catch (e) {
    throw new Error('Unit conversion failed: ' + e.message);
  }
}

async function convertUnitTime(files, targetFormat, body) {
  // If files provided and it's JSON => parse
  if (files && files.length) {
    const results = [];
    for (const f of files) {
      const json = JSON.parse(fs.readFileSync(f.path, 'utf8'));
      // Expect structure: [{ value: 10, from: 'm', to: 'cm' }, ...]
      const resultsForFile = (Array.isArray(json) ? json : [json]).map(item => {
        if (item.type === 'time') {
          // example convert seconds -> hh:mm
          if (item.from === 's' && item.to === 'hh:mm') {
            const s = parseInt(item.value,10);
            const hh = Math.floor(s/3600).toString().padStart(2,'0');
            const mm = Math.floor((s%3600)/60).toString().padStart(2,'0');
            return `${hh}:${mm}`;
          }
        } else {
          return convertUnits(item.value, item.from, item.to);
        }
      });
      results.push(resultsForFile);
      try { fs.unlinkSync(f.path); } catch(e){}
    }
    // create output json file
    const outPath = path.join('converted', `units_${Date.now()}.json`);
    fs.writeFileSync(outPath, JSON.stringify(results, null, 2));
    return [outPath];
  } else {
    // if values given in body
    const { value, from, to } = body;
    if (value == null || !from || !to) throw new Error('value, from and to required');
    const v = convertUnits(Number(value), from, to);
    const outPath = path.join('converted', `unit_${Date.now()}.txt`);
    fs.writeFileSync(outPath, v.toString());
    return [outPath];
  }
}

module.exports = { convertUnitTime };

