// WF3 — token salah: 403 tanpa mengubah data
const html = '<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
  + '<title>Link tidak valid</title></head><body style="font-family:system-ui,Arial,sans-serif;max-width:480px;margin:48px auto;padding:0 16px;color:#222">'
  + '<h2>Link tidak valid</h2><p>Link ini rusak atau sudah tidak berlaku. Ambil link terbaru dari digest pagi atau dari kolom Link WA di sheet.</p></body></html>';
return [{ json: { _resp: 'html', code: 403, html } }];
