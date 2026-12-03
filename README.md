# ⚔ Country War

بازی استراتژیک آنلاین چندنفره با ۲۰ کشور خیالی

- یک سرور مشترک (حداکثر ۵۰ بازیکن)
- ساخت ساختمان، آموزش نیرو، حمله، انتقال پول، بیانیه
- پنل ادمین (سازمان ملل)
- ذخیره‌سازی دائمی بازی
- دو زبانه (فارسی / English)

---

## اجرای محلی

```bash
# نصب وابستگی‌ها
npm install

# اجرای سرور
npm start
```

بعد برو به: [http://localhost:3000](http://localhost:3000)

---

## آپلود روی GitHub

```bash
git init
git add .
git commit -m "Initial commit - Country War"
git branch -M main
git remote add origin https://github.com/YOUR_USERNAME/country-war.git
git push -u origin main
```

> فایل‌های `node_modules` و `world.json` به‌خاطر `.gitignore` آپلود نمی‌شن.

---

## استقرار آنلاین (Deploy)

### روش پیشنهادی: Railway

1. برو به [railway.app](https://railway.app) و با GitHub وارد شو
2. **New Project** → **Deploy from GitHub repo**
3. ریپوی `country-war` رو انتخاب کن
4. Railway خودش تشخیص می‌ده و اجرا می‌کنه
5. بعد از دیپلوی، از بخش **Settings → Domains** یک دامنه رایگان بگیر

### روش جایگزین: Render

1. برو به [render.com](https://render.com)
2. **New → Web Service**
3. ریپوی گیت‌هاب رو وصل کن
4. تنظیمات:
   - **Build Command:** `npm install`
   - **Start Command:** `npm start`
5. سرویس رو بساز

---

## پنل ادمین

- دکمه **⚙** در صفحه اصلی
- رمز پیش‌فرض: `grokadmin2026`

**حتماً این رمز را در فایل `server.js` عوض کنید.**

قابلیت‌های ادمین:
- شروع / پایان فاز جنگ
- جنگ زمان‌دار
- دادن یا گرفتن بمب اتم
- بیانیه به نام سازمان ملل
- تنظیم سقف بیانیه روزانه
- پیام عمومی

---

## ساختار پروژه

```
country_war/
├── server.js          # سرور اصلی + منطق بازی
├── package.json
├── public/
│   ├── index.html
│   ├── client.js
│   └── style.css
├── .gitignore
└── README.md
```

---

## نکات مهم

- بازی به‌صورت خودکار در فایل `world.json` ذخیره می‌شود
- با ریستارت سرور، پیشرفت بازیکن‌ها حفظ می‌شود
- حداکثر ۵۰ بازیکن همزمان
