const fs = require('fs');
const path = require('path');

const CSS_DIR = path.join(__dirname, '../assets/css');
const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../assets/manifest.json'), 'utf8'));

// 1. Patch landingWhite_106eb76a23.css
const landingWhitePath = path.join(CSS_DIR, 'landingWhite_106eb76a23.css');
if (fs.existsSync(landingWhitePath)) {
  let css = fs.readFileSync(landingWhitePath, 'utf8');
  css = css.replace(/@import\s*["']https:\/\/assets\.falabella\.com\/[^"']*Lato\.css["'];?/gi, '@import "lato.css";');
  fs.writeFileSync(landingWhitePath, css, 'utf8');
  console.log('Patched landingWhite.css');
}

// 2. Patch f63efabd58e2561f_72bc01ed76.css
const f63Path = path.join(CSS_DIR, 'f63efabd58e2561f_72bc01ed76.css');
if (fs.existsSync(f63Path)) {
  let css = fs.readFileSync(f63Path, 'utf8');
  const iconReplacements = [
    {
      remote: 'https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/blt81992037b3a68062/64e8cbd72ca0795c4a0752e1/location_pin.svg',
      local: `../icons/${manifest['https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/blt81992037b3a68062/64e8cbd72ca0795c4a0752e1/location_pin.svg'].filename}`
    },
    {
      remote: 'https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/blt4197d5f25cc52c2c/65e5c8fd2c8bef058d623675/desktop_green.svg',
      local: `../icons/${manifest['https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/blt4197d5f25cc52c2c/65e5c8fd2c8bef058d623675/desktop_green.svg'].filename}`
    },
    {
      remote: 'https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/blt51db4e1838375ebb/65e5c8fd3b4c4f05dc7af6cc/mobile_user_green.svg',
      local: `../icons/${manifest['https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/blt51db4e1838375ebb/65e5c8fd3b4c4f05dc7af6cc/mobile_user_green.svg'].filename}`
    },
    {
      remote: 'https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/bltb316e686f5b8a270/64e75fbcffe8ee1bbc3e7a48/falabella.svg',
      local: `../icons/${manifest['https://images.falabella.com/v3/assets/blt7c5c2f2f888a7cc3/bltb316e686f5b8a270/64e75fbcffe8ee1bbc3e7a48/falabella.svg'].filename}`
    },
    {
      remote: 'https://images.sodimac.com/v3/assets/blt6a203fe6c6a9b6dd/blt2e9c3ad3a013aef7/Camera.svg',
      local: `../icons/${manifest['https://images.sodimac.com/v3/assets/blt6a203fe6c6a9b6dd/blt2e9c3ad3a013aef7/Camera.svg'].filename}`
    }
  ];

  iconReplacements.forEach(r => {
    css = css.split(r.remote).join(r.local);
  });

  fs.writeFileSync(f63Path, css, 'utf8');
  console.log('Patched f63efabd.css');
}

// 3. Patch any other CSS files with assets/icons/ or assets/images/
fs.readdirSync(CSS_DIR).forEach(f => {
  if (f.endsWith('.css')) {
    const p = path.join(CSS_DIR, f);
    let content = fs.readFileSync(p, 'utf8');
    // If a stylesheet has url(assets/icons/...) replace with url(../icons/...)
    content = content.replace(/url\((['"]?)assets\/(images|icons|fonts)\//gi, 'url($1../$2/');
    fs.writeFileSync(p, content, 'utf8');
  }
});
