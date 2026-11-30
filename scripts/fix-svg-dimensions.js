const fs = require('fs');
const path = require('path');

const ICONS_DIR = path.join(__dirname, '../assets/icons');

fs.readdirSync(ICONS_DIR).forEach(file => {
  if (!file.endsWith('.svg')) return;
  const filePath = path.join(ICONS_DIR, file);
  let svg = fs.readFileSync(filePath, 'utf8');

  // Check if svg tag lacks width/height
  const svgTagMatch = svg.match(/<svg\b([^>]*)>/i);
  if (!svgTagMatch) return;

  const attrs = svgTagMatch[1];
  const hasWidth = /\bwidth=["']/i.test(attrs);
  const hasHeight = /\bheight=["']/i.test(attrs);

  if (!hasWidth || !hasHeight) {
    const viewBoxMatch = attrs.match(/\bviewBox=["'][\d\.\-]+\s+[\d\.\-]+\s+([\d\.]+)\s+([\d\.]+)["']/i);
    if (viewBoxMatch) {
      const w = viewBoxMatch[1];
      const h = viewBoxMatch[2];
      let newAttrs = attrs;
      if (!hasWidth) newAttrs += ` width="${w}"`;
      if (!hasHeight) newAttrs += ` height="${h}"`;
      svg = svg.replace(svgTagMatch[0], `<svg ${newAttrs.trim()}>`);
      fs.writeFileSync(filePath, svg, 'utf8');
      console.log(`Updated dimensions for ${file}: ${w}x${h}`);
    }
  }
});
