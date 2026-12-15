# SKMT Finance App · சிவகிரி

Hire Purchase (HP), Daily Loan (DL), Daily Cash Book, Monthly Asal & Vatti, and Late Fees management system backed by Google Sheets.

## Project Structure

```
Loan-Application/
├── backend/                      # Node.js + Express REST API (port 4000)
│   ├── src/
│   │   ├── middleware/
│   │   │   └── auth.js           # Token auth, rate limiting, email OTP reset
│   │   ├── services/
│   │   │   ├── accounts.js       # Daily Accounts day-block parser & writer
│   │   │   ├── books.js          # Daily Book & Monthly Asal+Vatti logic
│   │   │   ├── dlmap.js          # Daily Loan (DL) & DL Interest logic
│   │   │   ├── latefees.js       # C.C. penalty calculator & Late Fees sheet
│   │   │   └── sheetmap.js       # Hire Purchase (HP) customer sheet parser
│   │   └── server.js             # Express server & API routes
│   ├── .env                      # Google Sheet IDs, Auth & SMTP credentials
│   ├── .env.example              # Environment variable template
│   ├── service-account.json      # Google Service Account key
│   └── package.json
│
├── app/                          # React + Vite Frontend (port 5173)
│   ├── public/
│   │   └── skmt-logo.png         # Official SKMT logo
│   ├── src/
│   │   ├── components/
│   │   │   └── Shell.jsx         # Auth guard, navbar, mobile nav & routing
│   │   ├── pages/
│   │   │   ├── HirePurchase.jsx  # Hire Purchase (HP) payment & receipt
│   │   │   ├── DailyLoan.jsx     # Daily Loan (DL) close & renewal
│   │   │   ├── DailyBook.jsx     # Daily cash book & bag cash entry
│   │   │   ├── Monthly.jsx       # Monthly Asal + Vatti summary
│   │   │   ├── LateFees.jsx      # Monthly Late Fees (C.C.) ledger
│   │   │   └── Login.jsx         # Sign In & Email OTP Forgot Password
│   │   ├── services/
│   │   │   └── api.js            # Authenticated fetch API client
│   │   ├── styles/
│   │   │   └── styles.css        # Design system & responsive styles
│   │   └── main.jsx              # React entry point
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
│
└── render.yaml                   # Render deployment configuration
```

## Running Locally

```powershell
# Terminal 1 – Backend (auto-restarts on file/.env changes)
cd backend
npm install
npm run dev

# Terminal 2 – Frontend
cd app
npm install
npm run dev
```


