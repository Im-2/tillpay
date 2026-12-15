// Public pages the Solana dApp Store requires: a site about the app, a privacy
// policy and terms of service, each on its own public HTTPS URL.
const REPO = 'https://github.com/Im-2/tillpay'
const UPDATED = '15 December 2026'

const page = (title: string, body: string) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Till Pay</title>
<style>
body{margin:0;background:#F2F2F4;color:#0B0B0F;font:16px/1.6 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
main{max-width:720px;margin:0 auto;padding:32px 20px 64px}
.card{background:#fff;border-radius:24px;padding:28px;box-shadow:0 8px 24px rgba(0,0,0,.06)}
h1{margin:0 0 4px;font-size:32px}h2{margin:28px 0 6px;font-size:19px}
p,li{color:#33333a}.sub{color:#8A8A93;margin:0 0 12px}
a{color:#2F6FEB}nav{margin-bottom:16px}nav a{margin-right:16px;font-weight:600;text-decoration:none}
</style></head><body><main>
<nav><a href="/about">Till Pay</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a></nav>
<div class="card"><h1>${title}</h1><p class="sub">Last updated ${UPDATED}</p>${body}</div>
</main></body></html>`

export const aboutPage = page(
  'Till Pay',
  `<p>Till Pay lets a small shop charge a price in dollars, euros, pounds, rupees or naira,
and lets the customer pay with whichever token they hold. The shop is paid in the token it chose.
The customer taps phones over NFC, or scans a QR code.</p>
<h2>Status</h2>
<p>Till Pay is an open-source hackathon project (CoinGecko &times; Superteam, Seeker Mobile Apps track).
It runs on <b>Solana devnet with test tokens</b>. No real funds move. Real mainnet SKR price and liquidity are
shown for information only, from CoinGecko.</p>
<h2>Source and contact</h2>
<p>Source code: <a href="${REPO}">${REPO}</a><br>
Questions and bug reports: <a href="${REPO}/issues">${REPO}/issues</a></p>
<p>Price data by <a href="https://www.coingecko.com">CoinGecko</a>.</p>`,
)

export const privacyPage = page(
  'Privacy Policy',
  `<p>Till Pay is built to collect as little as possible. This policy explains what the app and its server
(this website) store, and why.</p>
<h2>What we store</h2>
<ul>
<li><b>Your wallet's public address.</b> It identifies the shop owner and the buyer on a receipt. It is public on the blockchain anyway.</li>
<li><b>Shop details you enter:</b> shop name, price currency, and which token you want to receive.</li>
<li><b>Charges and receipts:</b> amount, currency, token, transaction signature, time, and refund status.</li>
<li><b>A push notification token</b> for each phone you register, so the shop can be told when a payment arrives. You can use the app without allowing notifications.</li>
<li><b>Staff pairing:</b> the public address of any staff phone you pair to your shop.</li>
</ul>
<h2>What we never see or store</h2>
<ul>
<li>Your wallet's private key or seed phrase. Signing happens inside your own wallet app through Mobile Wallet Adapter.</li>
<li>Your name, email address, phone number, contacts, location, photos or advertising identifiers.</li>
</ul>
<h2>Who processes data</h2>
<ul>
<li><b>Vercel</b> hosts the server and <b>Upstash</b> stores the records above.</li>
<li><b>Solana RPC providers</b> receive the public transactions you submit.</li>
<li><b>CoinGecko</b> supplies token prices. Requests to it contain token addresses only, never user data.</li>
<li><b>Expo and Google Firebase</b> deliver push notifications, using the push token.</li>
</ul>
<h2>Permissions the app asks for</h2>
<ul>
<li><b>Camera</b>: to scan a payment QR code. Images are not stored or sent anywhere.</li>
<li><b>NFC</b>: to tap phones together to pay.</li>
<li><b>Notifications</b> (optional): payment alerts.</li>
<li><b>Network</b>: to reach the server and the Solana network.</li>
</ul>
<h2>Retention and deletion</h2>
<p>Receipts and shop records are kept while the project runs. To have your shop and receipts deleted, open an issue at
<a href="${REPO}/issues">${REPO}/issues</a> with your wallet's public address. Blockchain transactions are public and cannot be deleted by anyone.</p>
<h2>Children</h2>
<p>Till Pay is not directed at children under 13.</p>
<h2>Changes</h2>
<p>We will update the date above when this policy changes.</p>`,
)

export const termsPage = page(
  'Terms of Service',
  `<p>By using Till Pay you agree to these terms.</p>
<h2>Test software</h2>
<p>Till Pay currently runs on Solana <b>devnet</b>. Test tokens have no value. The app and server are provided
&ldquo;as is&rdquo;, without warranty of any kind, and may be reset or switched off at any time.</p>
<h2>Your wallet</h2>
<p>You are responsible for your wallet, your keys and every transaction you approve. Till Pay never holds your private keys.
Blockchain transactions are final.</p>
<h2>Prices</h2>
<p>Token prices come from CoinGecko and are shown for convenience. A price is locked for 30 seconds once you
approve to pay; it is not financial advice and we do not guarantee its accuracy.</p>
<h2>Refunds</h2>
<p>Only the shop owner can refund a sale, once per receipt, and a sale paid from the shop's own wallet cannot be refunded.</p>
<h2>Acceptable use</h2>
<p>Do not use Till Pay to break the law, to defraud anyone, or to disrupt the service.</p>
<h2>Liability</h2>
<p>To the fullest extent permitted by law, the authors are not liable for any loss arising from the use of Till Pay.</p>
<h2>Contact</h2>
<p><a href="${REPO}/issues">${REPO}/issues</a></p>`,
)
