# Glassly Browser

Electron (Windows / macOS / Linux) + Capacitor (Android) ile çalışan, glassmorphism tasarımlı, `ai.glassly.biz` entegreli tarayıcı. Aynı React arayüzü iki tarafta da kullanılır.

## GitHub'dan otomatik kurulum dosyaları
`v` ile başlayan bir etiket (tag) gönderince `.github/workflows/release.yml` çalışır ve **Releases** sayfasına şunları yükler:
`.exe` (kurulum + portable) · `.dmg` · `.deb` · `.AppImage` · `.apk`

```bash
git tag v0.1.0
git push origin v0.1.0
```
Etiket olmadan elle denemek için: GitHub → Actions → Release → Run workflow (dosyalar "Artifacts" altında).

## Yerel geliştirme
```bash
npm install
npm run dev          # masaüstü, hot reload
npm start            # üretim derlemesini yerelde çalıştır
npm run dist:win | dist:mac | dist:linux | dist:deb
```
Android (Android Studio + JDK 17 gerekir):
```bash
npx cap add android
cp mobile/android/*.java android/app/src/main/java/biz/glassly/browser/
npm run android:apk   # android/app/build/outputs/apk/debug/app-debug.apk
```

## Kısayollar (masaüstü)
Ctrl/Cmd+T yeni sekme · W kapat · L adres çubuğu · D yer imi · J AI paneli · Shift+J sayfayı özetle · Shift+L dikey/yatay düzen · F12 geliştirici araçları

## ai.glassly.biz ile sözleşme
Panel `https://ai.glassly.biz/?src=glassly-browser[&q=...]` adresini yükler. Sitenizde şunları dinleyin:

```js
window.addEventListener('message', (e) => {
  const m = e.data;
  if (!m || m.source !== 'glassly-browser') return;
  if (m.type === 'ask') {/* m.prompt */}
  if (m.type === 'summarize') {/* m.prompt, m.page = { url, title, lang, selection, text } */}
});
// Yalnızca masaüstü: bağlamı kendiniz isteyin
if (window.glasslyBrowser) window.glasslyBrowser.requestPageContext().then(console.log);
```
