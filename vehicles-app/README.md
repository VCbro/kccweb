# KCC Vehicles — gaadiyon ka hisab (Windows app)

Alag, simple Windows app: **kitni gaadiyan hain, kaun si kahan hai, kab se, aur kab kahan gayi**.
Website se bilkul alag hai, iske liye internet ya login ki zarurat nahi hai.

## Kaise chalayein
1. `downloads/KCC-Vehicles-Windows.zip` download karke extract karein. Usme `KCC-Vehicles` naam ka folder milega.
2. Us folder ko kahin bhi rakhein, jaise `D:\KCC-Vehicles`.
3. `KCC-Vehicles.exe` par double-click karein. App ki apni window khulegi.
   - Agar Windows "protected your PC" dikhaye, to **More info → Run anyway** dabayein. Aisa isliye aata hai kyunki exe par company ka paid signature nahi hai.

## Naya version kaise lagayein (data surakshit rehta hai)
1. App band karein.
2. Naye ZIP se sirf **`KCC-Vehicles.exe`** nikaal kar apne `KCC-Vehicles` folder me purane exe ki jagah rakh dein (Replace).
3. **`KCC-Vehicles-Data` folder ko na chhedein.** Saara data usi me hai.
Naya exe purana data bina badle padhta hai, aur khulte hi ek backup bhi bana leta hai.

## Password lock: dusron ko app dena
- Bina password ke app **sirf dekhne** ke liye hai. Jodna, badalna, hatana, gaadi bhejna, backup wapas laana aur Settings, sab band rehta hai.
  Ye rok sirf screen par nahi, app ke andar (server par) bhi lagi hai.
- Pehli baar **"🔒 Badlav / Setting"** dabakar malik ka password banayein. Uske baad wahi button unlock/lock karta hai.
  Kuch minute khali rehne par app apne aap lock ho jati hai (Settings me samay chun sakte hain).
- Right-click menu, Ctrl+S/U/P jaise browser shortcut, aur kheench kar file bahar le jaana band hai.
- **⚙️ Settings** (sirf password ke baad): app ka naam, company ka naam, rang (6 theme), dark mode, auto-lock ka samay,
  bina password wale kaunse section dekhein, aur password badalna. Aage aane wale naye features ki settings bhi yahin aayengi.
- **Password bhool gaye?** `KCC-Vehicles-Data` folder me `RESET-PASSWORD.txt` naam ki khali file banakar app kholein. Password hat jayega, data waisa hi rahega.

## Backup file se data wapas laana
**💾 Backup / Excel** page par:
- **📥 Backup file chunein**: koi bhi backup `.json` ya `.xlsx` (Backup folder, pendrive, WhatsApp, Google Drive) chunein. App ka data usi file jaisa ho jayega.
  Isse pehle abhi ka data apne aap backup ho jata hai, isliye kuch nahi khota. Password aur app ka look waise hi rehte hain.
- **📤 Backup file save karein**: ek file Downloads me save hoti hai, jise pendrive ya WhatsApp par rakh sakte hain.
- Neeche purane backup ki list hai. **↩️ Wapas laayein** se koi bhi purana backup ek click me laga sakte hain.

## Direct app
- Exe ab kaali (console) window nahi kholta. App apni alag window me khulti hai jisme address bar ya tab nahi hote.
  Ye Windows ke andar wale Edge ka istemal karti hai, aur Chrome ho to bhi chalegi.
- Window band karte hi data save hota hai, backup banta hai, aur app band ho jati hai.
- Koi gadbad ho to `KCC-Vehicles-Data\app-log.txt` me likha milta hai.

## Kya hai andar (sections)
| Section | Kaam |
|---|---|
| 📊 Dashboard | Kul gaadiyan, saare types ki ginti, **kahan kya hai** (har site ka card), repair me kitni, pepar (Insurance/PUC/Fitness) khatam hone wale |
| 🚜 Gaadiyan | List, search, filter (type / jagah / sthiti), nayi gaadi, badlav, ek saath kai gaadiyan bhejo |
| 🔁 Aana-Jaana | Kaun si gaadi kab, kahan se kahan gayi (galti ho to aakhri entry ↩️ wapas) |
| 📍 Site / Jagah | Nayi site jodo, band karo |
| 🏷️ Gaadi ke prakar | Bike, JCB, Hitachi, Fiori, Mixer, Tractor, Trailer, Tanker pehle se hain. Naye prakar jodte waqt 22 SVG icon me se chunein: excavator, backhoe, Fiori, transit mixer, mixer machine, tractor, trolley, tanker, dumper, truck, crane, roller, dozer, loader, grader, forklift, concrete pump, pickup, car, bike, generator, compactor, borewell |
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
