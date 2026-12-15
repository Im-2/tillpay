# Phone testing checklist

Everything here needs real Android phones and is **untested** until ticked. Phone A is the **seller**, Phone B is the **buyer**. Both need NFC switched on and the Till Pay APK installed. Each needs a devnet wallet: Seed Vault on a Seeker, otherwise Fake Wallet set to devnet.

Write down anything that fails: the step number, what you saw, and a screenshot if you can.

## 1. Install
- [ ] 1.1 Install the APK on both phones. The app opens to the **Charge** tab with a dark screen and a large keypad.
- [ ] 1.2 Settings → Connected devices → NFC: on, on both phones.

## 2. Owner sign-in (Phone A)
- [ ] 2.1 **Shop** → *Sign in with wallet* → the wallet opens → approve the sign-in message.
- [ ] 2.2 Name the shop, pick **USD**, pick **Test USDC**, then Save. The Charge tab now shows the keypad, not "Set up a shop".

## 3. Test money (Phone B)
- [ ] 3.1 On Phone B, open any payment link (step 4.2 gives one), *Connect wallet*, then **Get test money**.
- [ ] 3.2 About 10 s later the token list shows balances: SOL 0.1, tUSDC 50, tSKR, tBONK, tJUP.
- [ ] 3.3 Tap **Get test money** again. It should say you already got test money today.

## 4. Tap to pay (headline)
- [ ] 4.1 Phone A: type `2.50` → **Charge**. "Ready to tap" is shown in green. The screen stays on.
- [ ] 4.2 Phone B: open Till Pay → **Pay**. It shows "Hold your phone to the seller's phone".
- [ ] 4.3 Put the phones back to back. Phone B opens the payment screen for $2.50 within about 1 s.
- [ ] 4.4 Phone B: choose **tUSDC**. A price lock appears with a 30 s countdown bar.
- [ ] 4.5 **Pay** → approve in the wallet → Phone B shows "Paid".
- [ ] 4.6 Phone A turns green and says **"Two dollars fifty received"** out loud, with a vibration.
- [ ] 4.7 Phone A → **View receipt** → explorer link opens the devnet transaction.

## 5. Fallbacks
- [ ] 5.1 New charge on A. On B: **Pay** → **Scan QR code** → point at A's QR. The payment screen opens.
- [ ] 5.2 New charge. On A tap **Copy payment link**, send it to B (any chat app), copy it on B, then **Pay** → **Paste** → **Open**. It opens.
- [ ] 5.3 Turn NFC off on A, then start a charge. It says NFC is off and offers a settings button; the QR is still shown.
- [ ] 5.4 On B, tap the link inside a chat app. Android opens Till Pay directly, or the web page offers "Open in Till Pay".

## 6. Any token in, chosen token out
- [ ] 6.1 Charge $1.00 on A. On B pay with **tBONK**. A receives tUSDC, and the receipt shows "paid in tBONK, got tUSDC" with the CoinGecko rate.
- [ ] 6.2 A: **Shop** → payout **Keep what the buyer sends**. Charge $1.00, B pays in **SOL**. The receipt shows SOL received directly.

## 7. Price lock
- [ ] 7.1 Choose a token, wait more than 30 s, then tap **Pay**. It says the price expired and asks you to choose again.
- [ ] 7.2 Cancel inside the wallet. The app says it was cancelled, with no error page.

## 8. Junk-token shield
- [ ] 8.1 (After tJUNK is set up.) Get test money again on a fresh wallet. tJUNK is listed as **Refused** with the real liquidity figure.
- [ ] 8.2 Charge $150. Any token whose liquidity is too small for that payment is refused with "payment too large".

## 9. Double payment
- [ ] 9.1 Open the same charge on B and on a third phone (or B twice via the link). Pay on both. Only one succeeds; the other is told the charge is closed.

## 10. Attendant mode
- [ ] 10.1 A: **Shop** → *Add a staff phone* → QR shown.
- [ ] 10.2 B: **Shop** (signed out) → *Join as staff* → **Scan pairing QR** → name it "Till 2".
- [ ] 10.3 B: Charge $1.00. Pay from a third wallet (or Fake Wallet on another device). The money goes to **A's owner wallet** (check the receipt or explorer).
- [ ] 10.4 B has no Refund button on receipts.
- [ ] 10.5 A: **Shop** → Staff phones → remove "Till 2". B's next action asks it to join again.

## 11. Push
- [ ] 11.1 A: **Shop** → **Turn on sale alerts** → allow notifications.
- [ ] 11.2 A sale taken on the attendant phone shows a notification on A: "Received $1.00 USD".

## 12. Refund
- [ ] 12.1 A: open a receipt → **Refund** → confirm → approve in the wallet. The receipt shows "Refunded" with an explorer link.
- [ ] 12.2 Try to refund the same receipt again. Refused.
- [ ] 12.3 Connect a different wallet than the shop's and try to refund. Refused before signing.

## 13. Widget
- [ ] 13.1 Long-press the home screen → Widgets → **Till Pay: sales today** → place it.
- [ ] 13.2 It shows the shop name, today's total and the sale count. After a new sale, open **Sales** in the app and the widget updates.
- [ ] 13.3 Tap the widget. The app opens.

## 14. Other currencies
- [ ] 14.1 A: currency **INR**. Charge ₹200. B sees the token amounts; on success, A says "Two hundred rupees received".

## Redesign and SKR checks (untested on a real phone)

- **Success screens:** after a buyer pays, the buyer sees a mint "Paid" screen; the seller sees a mint "Received" screen with a drawn tick and counting amount. Not yet seen on screen (the emulator display froze after returning from Fake Wallet). Confirm both, and that haptics and speech still fire.
- **Seeker owner chip:** on a Seeker whose wallet holds the Seeker Genesis Token, Settings and the price-lock screen should show "Seeker owner". The server check is tested live; the chip itself is not seen.
- **Real SKR panel:** pay with tSKR and confirm the "Real SKR price · mainnet" panel shows (seen on the emulator).
- **Tab bar:** Home, Sales, Charge, Pay, Settings. Check it on a phone with gesture navigation.

- **Release APK sign-in (fixed, retest on a phone):** the old failure ("Signature did not verify") came from connecting in one wallet session and signing in another. Fixed: authorize + sign now happen in one session with a challenge fetched beforehand; the same for pay and refund. Confirmed with Phantom on the emulator (connect, sign-in, pay, refund, with screenshots). Still **untested** on real hardware and with the Seed Vault wallet on a Seeker.
- **Phantom approval timing:** Phantom shows two sheets (Connect, then Confirm). Approve within about a minute; after that the transaction expires and the app says "The wallet took too long to approve".
- **Refund with a second wallet app:** the refund was tested with a scripted buyer. With two phones, confirm the refunded amount arrives in the buyer's wallet.
