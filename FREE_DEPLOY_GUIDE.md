# CPI Portal — 100% Free Live Demo Deployment Guide (No Azure, $0/month)

Ye `free-demo/` folder **exact wahi React GUI + FastAPI backend** rakhta hai jo aap local par chala rahe hain, aur **Free Cloud PostgreSQL Database (Neon)** + **Free Cloud Backend/GUI Hosting (Render.com)** ke liye pre-configured hai. Laptop band hone par bhi customer public HTTPS URL par login karke saare pages test kar payega.

---

## Step 1: Free Database Banayein (Neon PostgreSQL — $0 Forever)
> Neon ka free tier expire nahi hota (0.5 GB free forever, credit card nahi lagta).

1. https://neon.tech par jaakar **Sign Up (GitHub se)** karein.
2. **Create Project** (`cpi-portal-demo`) click karein (Region: Singapore ya apna nearest).
3. Dashboard par **Connection String** copy karein — ye kuch aisa dikhega:
   ```
   postgresql://neondb_owner:xxxx@ep-xxxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```
   *(Agar aap Step 1 skip karein aur `DATABASE_URL` khali chhodein, tab bhi app built-in SQLite se chal jayega, lekin container restart par data reset hoke fresh seed state par aayega. Neon add karne par data permanently save rahega.)*

---

## Step 2: `free-demo/` Code GitHub par Push Karein

Aap 2 tareeke se push kar sakte hain:

- **Option A (Alag repo — sabse clean):**
  `free-demo/` folder ke andar Git init karke ek naye GitHub repo (e.g. `CPI_Portal_Free_Demo`) me push kar dein:
  ```powershell
  cd d:\cpi-portal\free-demo
  git init
  git add .
  git commit -m "Free demo deployment ready (Neon DB + Render)"
  git branch -M main
  git remote add origin https://github.com/<YOUR_USERNAME>/CPI_Portal_Free_Demo.git
  git push -u origin main
  ```
- **Option B (Existing `CPI_Portal` repo se):**
  Agar aap existing repo me `free-demo/` push karte hain, to Render me **Root Directory** ko `free-demo` set kar dein.

---

## Step 3: Free Backend + Exact GUI Deploy Karein (Render.com — $0/month)

1. https://dashboard.render.com par **GitHub** se login karein.
2. **New +** → **Blueprint** (Option A ke liye) click karein aur apna repo select karke **Apply** kar dein.
   *(Option B use karne par: **New + → Web Service** → repo select → **Root Directory:** `free-demo` → **Runtime:** `Docker` → **Instance Type:** `Free ($0/month)`)*
3. Render service ke **Environment** tab me jaakar:
   - `DATABASE_URL` me Step 1 wala apna **Neon PostgreSQL URL** paste karein aur **Save, rebuild, and deploy** click karein.
   - `AUTO_SEED` = `true` (already set — pehli baar tables aur saare demo users/bookings automatically create ho jayenge).
   - `SECRET_KEY` = auto-generated.
4. Build complete hone par Render aapko public HTTPS link dega (jaise `https://cpi-portal-free.onrender.com`). Same URL par **exact wahi React GUI** aur FastAPI backend dono live chalenge!

---

## Customer Demo Login Accounts

| Role | Username | Password | Data Scope |
| :--- | :--- | :--- | :--- |
| Super User / Admin (KZT) | `kzt` | `CPI2026!` | Full system access |
| Agent 1 (Reservation Team) | `agent1` | `CPI2026!` | Isolated to Agent 1 bookings/sheets (`DW5TMW`, `CEBUFORTUNE`) |
| Agent 2 (Booking Team) | `agent2` | `CPI2026!` | Isolated to Agent 2 bookings/sheets (`CPI-TERESITA`) |
| Approver (Nancy VP) | `nancy` | `CPI2026!` | Approves all requests across both agents |
| Finance (Teesh) | `teesh` | `CPI2026!` | Approved tax, NCF, RMT & ROE totals across all agents |

---

## Optional: Separate Frontend (Vercel) + Backend (Render)
Agar aap frontend ko alag se **Vercel Free** par rakhna chahein:
1. Vercel me `free-demo/frontend` import karein (`vercel.json` already included hai).
2. Vercel Environment Variable add karein:
   `VITE_API_BASE_URL=https://cpi-portal-free.onrender.com`
3. Render backend par `CORS_ORIGINS=*` already enabled hai, isliye cross-domain calls turant kaam karengi.
