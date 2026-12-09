// Draws the app icon from the current theme colors (--outer, --card, --ink)
window.appIcon = (() => {
  const ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 96, 128, 256];
  const FONT = '"Averia Serif Libre", Georgia, serif';

  // Edges snapped to whole pixels so small sizes stay crisp
  function roundRect(ctx, size, inset, radius) {
    const s = size / 1024;
    const i = Math.round(inset * s);
    ctx.beginPath();
    ctx.roundRect(i, i, size - i * 2, size - i * 2, radius * s);
    ctx.fill();
  }

  // Laid out on a 1024 grid; sizes up to 48px get tighter padding and a bolder mark
  function draw(size) {
    const css = getComputedStyle(document.documentElement);
    const color = (name) => css.getPropertyValue(name).trim();
    const small = size <= 48;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = color('--outer');
    roundRect(ctx, size, small ? 24 : 72, small ? 230 : 200);
    ctx.fillStyle = color('--card');
    roundRect(ctx, size, small ? 104 : 168, small ? 150 : 120);
    ctx.scale(size / 1024, size / 1024);

    const fontSize = small ? 600 : 440;
    ctx.font = `700 ${fontSize}px ${FONT}`;
    ctx.letterSpacing = `${fontSize * -0.02}px`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const m = ctx.measureText('//');
    const y = 512 + (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / 2 + (small ? -20 : -14);
    ctx.fillStyle = ctx.strokeStyle = color('--ink');
    ctx.fillText('//', 512, y);
    if (small) {
      ctx.lineWidth = 26;
      ctx.lineJoin = 'round';
      ctx.strokeText('//', 512, y);
    }
    return canvas.toDataURL('image/png');
  }

  async function images() {
    await document.fonts.load(`700 100px ${FONT}`);
    return {
      bg: getComputedStyle(document.documentElement).getPropertyValue('--outer').trim(),
      ico: ICO_SIZES.map((size) => ({ size, png: draw(size) })),
      big: draw(1024),
    };
  }

  return { images };
})();
