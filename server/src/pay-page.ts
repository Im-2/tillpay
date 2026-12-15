/** What a phone camera or browser shows for https://<domain>/pay/<id>. Opens the app if installed. */
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

export function payPageHtml(opts: {
  id: string
  charge: { fiatAmount: string; currency: string; status: string } | null
  shopName: string | null
}) {
  const id = esc(opts.id)
  const amount = opts.charge ? `${esc(opts.charge.fiatAmount)} ${esc(opts.charge.currency)}` : null
  const intent = `intent://pay/${id}#Intent;scheme=tillpay;package=com.tillpay.app;end`
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Till Pay</title>
<style>
body{margin:0;font-family:system-ui,sans-serif;background:#0b0f0c;color:#f4f7f2;display:flex;min-height:100vh;align-items:center;justify-content:center;text-align:center}
main{padding:32px;max-width:420px}
.amt{font-size:56px;font-weight:800;margin:8px 0 4px}
.shop{opacity:.75;font-size:18px}
a.btn{display:block;margin:32px 0 12px;padding:18px;border-radius:16px;background:#2ee66b;color:#06210f;font-weight:800;font-size:20px;text-decoration:none}
small{opacity:.6;display:block;margin-top:16px;line-height:1.5}
</style></head><body><main>
<div>Till Pay</div>
${amount ? `<div class="amt">${amount}</div><div class="shop">${esc(opts.shopName ?? '')}</div>` : '<div class="amt">Payment</div>'}
${opts.charge && opts.charge.status !== 'open' ? `<p>This payment request is ${esc(opts.charge.status)}.</p>` : `<a class="btn" href="${intent}">Pay with Till Pay</a>`}
<small>Payment code: ${id}<br>Till Pay runs on Solana devnet with test tokens.</small>
</main></body></html>`
}
