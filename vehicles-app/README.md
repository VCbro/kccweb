# KCC Vehicles — gaadiyon ka hisab (Windows app)

Alag, simple Windows app: **kitni gaadiyan hain, kaun si kahan hai, kab se, aur kab kahan gayi**.
Website se bilkul alag hai, iske liye internet ya login ki zarurat nahi hai.

## Kaise chalayein
1. `downloads/KCC-Vehicles-Windows.zip` download karke extract karein. Usme `KCC-Vehicles` naam ka folder milega.
2. Us folder ko kahin bhi rakhein, jaise `D:\KCC-Vehicles`.
3. `KCC-Vehicles.exe` par double-click karein. App ki apni window khulegi.
   - Agar Windows "protected your PC" dikhaye, to **More info → Run anyway** dabayein. Aisa isliye aata hai kyunki exe par company ka paid signature nahi hai.

## Kya hai andar (sections)
| Section | Kaam |
|---|---|
| 📊 Dashboard | Kul gaadiyan, saare types ki ginti, **kahan kya hai** (har site ka card), repair me kitni, pepar (Insurance/PUC/Fitness) khatam hone wale |
| 🚜 Gaadiyan | List, search, filter (type / jagah / sthiti), nayi gaadi, badlav, ek saath kai gaadiyan bhejo |
| 🔁 Aana-Jaana | Kaun si gaadi kab, kahan se kahan gayi (galti ho to aakhri entry ↩️ wapas) |
| 📍 Site / Jagah | Nayi site jodo, band karo |
| 🏷️ Gaadi ke prakar | Bike, JCB, Hitachi, Fiori, Mixer, Tractor, Trailer, Tanker pehle se hain, aur jo chahein khud jodein |
| 💾 Backup / Excel | Excel kholo, folder kholo, abhi backup lo, purana backup wapas lao |

Hindi / English ka button neeche-baayen hai.

## Data kahan save hota hai
Exe ke paas `KCC-Vehicles-Data\` folder apne aap banta hai:
- `Vehicles.xlsx`: poora data Excel me. Isme Summary, All Vehicles, Movement History, Sites, Types aur **har site/jagah ki alag sheet** hai. Nayi site jodte hi uski nayi sheet ban jati hai.
- `vehicles.json`: app ka main data. Har badlav turant isme save hota hai.
- `Backup\`: app kholne aur band karne par har baar tareekh wali copy (json + xlsx) banti hai. Aakhri 200 copies rakhi jati hain.

**Band karna:** app window band karein ya "Band karein (save)" dabayein. Sab Excel me save hota hai, backup banta hai, aur app band ho jati hai.
Agar Excel file khuli hui ho to app ek chetavni dikhati hai. Data phir bhi safe rehta hai, aur Excel band karte hi file apne aap update ho jati hai.

**Poora backup:** `KCC-Vehicles` folder ko pendrive ya Google Drive me copy kar lein. Naye PC par wahi folder chalane se saara data mil jayega.

## Developer: exe dobara banana
```bash
cd vehicles-app
npm install
node build.mjs          # dist/KCC-Vehicles-Windows.zip
```
Build Node ka official `node.exe` (wahi version jo build machine par hai) download karti hai, usme icon/naam lagati hai, aur app ka code
("single executable application") andar daal deti hai. Aage naye section (diesel, service, kiraya…) `src/ui.html` ki `SECTIONS` list aur `src/main.js` me jodne hain.
