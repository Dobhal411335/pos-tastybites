import path from 'path';
import { fileURLToPath } from 'url';
import { randomBytes } from 'crypto';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Giftcard from '../src/models/menu/Giftcard.js';
import Restaurant from '../src/models/Restaurant.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load .env.local from Web/
dotenv.config({ path: path.resolve(__dirname, '../.env.local') });

const MONGODB_URI = process.env.MONGODB_URI;

if (!MONGODB_URI) {
  console.error('❌ MONGODB_URI is not defined in Web/.env.local');
  process.exit(1);
}

// Same generator used in src/app/api/menu/giftcards/route.js
const generateGiftCardCode = () => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed O, I, 0, 1

  const randomPart = (length) => {
    const buf = randomBytes(length);
    let out = '';
    for (let i = 0; i < length; i++) out += chars[buf[i] % chars.length];
    return out;
  };

  return `TB-${randomPart(5)}`;
};

// Same date parser used in src/app/api/menu/giftcards/route.js
function parseIssueDate(raw) {
  if (!raw) return null;
  const s = String(raw).trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (match) {
    const [, y, m, d] = match.map(Number);
    return new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  }
  const parsed = new Date(s);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

async function generateUniqueCode(restaurantId) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const candidate = generateGiftCardCode();
    const exists = await Giftcard.exists({ restaurant: restaurantId, code: candidate });
    if (!exists) return candidate;
  }
  throw new Error('Could not generate a unique TB-XXXXX gift card code after 20 attempts');
}

// Set to true to test with ONLY Row 1 ('001').
// Set to false (or run with --all) to import the remaining rows (2–74).
const TEST_FIRST_ROW_ONLY = !process.argv.includes('--all');

// Extracted rows from the 4 uploaded Card Register sheets (Rows 1–74).
// - name: always set to sheetCode (e.g. '001', '003', '150')
// - code: auto-generated TB-XXXXX (same as API)
// - recipientName: sheet name when present, else sheetCode
const allGiftcardData = [
  // Page 1 (Row 1 - Test Row)
  { sheetCode: '001', value: 50, balance: 0, issueDate: '2023-06-16', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  // Page 1 (Rows 2–17)
  { sheetCode: '003', value: 20, balance: 0, issueDate: '2023-07-26', recipientName: 'Wima', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '004', value: 20, balance: 0, issueDate: '2023-07-26', recipientName: 'Wima', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '005', value: 20, balance: 0, issueDate: '2023-07-26', recipientName: 'Wima', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '008', value: 10, balance: 10, issueDate: '2023-09-03', recipientName: 'Marion', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '010', value: 100, balance: 30, issueDate: '2023-11-16', recipientName: 'Brian', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '012', value: 25, balance: 25, issueDate: '2023-12-02', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '013', value: 50, balance: 27.88, issueDate: '2023-12-05', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '014', value: 20, balance: 5.1, issueDate: '2023-12-05', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '015', value: 50, balance: 0, issueDate: '2023-11-02', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '016', value: 20, balance: 0, issueDate: '2023-12-15', recipientName: 'George', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '017', value: 50, balance: 23, issueDate: '2023-12-20', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '018', value: 50, balance: 50, issueDate: '2023-11-30', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '019', value: 40, balance: 40, issueDate: '2023-12-22', recipientName: 'Rob', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '020', value: 100, balance: 20.57, issueDate: '2023-12-23', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '021', value: 25, balance: 12, issueDate: '2023-12-31', recipientName: 'Susanna', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '022', value: 50, balance: 23.6, issueDate: '2024-01-19', recipientName: 'Danna', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },

  // Page 2 (Rows 18–37)
  { sheetCode: '023', value: 25, balance: 9.9, issueDate: '2024-04-16', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '025', value: 50, balance: 50, issueDate: '2024-03-30', recipientName: 'Don', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '027', value: 50, balance: 50, issueDate: '2024-04-06', recipientName: 'B+H Cates', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '28', value: 50, balance: 50, issueDate: '2024-04-20', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '29', value: 25, balance: 25, issueDate: '2024-04-26', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '30', value: 25, balance: 25, issueDate: '2024-04-26', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '31', value: 40, balance: 0, issueDate: '2024-04-27', recipientName: 'J+G', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '32', value: 22, balance: 22, issueDate: '2024-06-19', recipientName: 'Billy', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '39', value: 75, balance: 75, issueDate: '2024-06-28', recipientName: 'Don Brunzlow', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '40', name: 'Two B.F', value: 50, balance: 0, issueDate: '2024-08-07', recipientName: 'Legion', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '41', value: 50, balance: 50, issueDate: '2024-08-08', recipientName: 'Guest St.p Golf tour', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '42', value: 50, balance: 50, issueDate: '2024-08-14', recipientName: 'Big brother big sister', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '43', value: 50, balance: 50, issueDate: '2024-08-24', recipientName: 'J+P Paul', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '44', value: 25, balance: 25, issueDate: '2024-08-24', recipientName: 'John', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '46', value: 100, balance: 100, issueDate: '2024-08-30', recipientName: 'Sue + Paul', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '51', value: 50, balance: 50, issueDate: '2024-10-16', recipientName: 'Marg Palsa', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '54', value: 100, balance: 100, issueDate: '2024-11-14', recipientName: 'Bob and Doris', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '059', value: 20, balance: 20, issueDate: '2024-12-13', recipientName: 'Chris Shaw', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '73', name: '2 Lunch', value: 50, balance: 50, issueDate: '2025-02-25', recipientName: 'Ron', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '76', value: 50, balance: 50, issueDate: '2025-04-15', recipientName: 'Marie', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },

  // Page 3 (Rows 38–56)
  { sheetCode: '077', value: 50, balance: 50, issueDate: '2025-06-18', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '78', value: 50, balance: 50, issueDate: '2025-08-05', recipientName: 'St. peter church', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '79', value: 25, balance: 25, issueDate: '2025-10-24', recipientName: 'Marg Palsa', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '83', value: 50, balance: 9.12, issueDate: '2025-12-08', recipientName: 'West Care center', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '84', value: 50, balance: 50, issueDate: '2025-12-16', recipientName: 'Bill & Louise', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '85', value: 100, balance: 25.82, issueDate: '2025-12-16', recipientName: 'Bob', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '88', value: 25, balance: 25, issueDate: '2025-11-26', recipientName: 'David', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '89', value: 25, balance: 25, issueDate: '2025-11-26', recipientName: 'Brenda', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '95', value: 50, balance: 50, issueDate: '2025-06-11', recipientName: 'Grand bend legend', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '100', value: 50, balance: 50, issueDate: '2025-11-05', recipientName: 'Bob', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '98', name: '98 - Cancelled', value: 0, balance: 0, issueDate: null, recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: false, paymentMethod: null, status: 'Inactive' },
  { sheetCode: '99', name: '99 - Cancelled', value: 0, balance: 0, issueDate: null, recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: false, paymentMethod: null, status: 'Inactive' },
  { sheetCode: '101', value: 30, balance: 30, issueDate: '2025-12-05', recipientName: 'Shannon', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '104', value: 100, balance: 61.58, issueDate: '2025-12-24', recipientName: 'Chris and bella', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '106', value: 25, balance: 25, issueDate: '2026-01-06', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '107', value: 50, balance: 50, issueDate: '2026-01-05', recipientName: 'De Corte', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '108', value: 50, balance: 50, issueDate: '2026-01-05', recipientName: 'De Corte', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '109', value: 25, balance: 25, issueDate: '2026-01-08', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '113', value: 50, balance: 50, issueDate: '2026-02-03', recipientName: 'North Mid Historical Society', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },

  // Page 4 (Rows 57–74)
  { sheetCode: '114', value: 50, balance: 50, issueDate: '2026-02-11', recipientName: 'Romand Rose', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '115', value: 22.26, balance: 22.26, issueDate: '2026-02-11', recipientName: 'Marie', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '117', value: 50, balance: 50, issueDate: '2026-05-01', recipientName: 'Linda Foran', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '118', value: 40, balance: 40, issueDate: '2026-05-14', recipientName: 'Anne Cottel', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '119', value: 100, balance: 100, issueDate: '2026-06-13', recipientName: 'Claire Cooper', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '121', value: 50, balance: 50, issueDate: '2026-06-21', recipientName: 'Bev', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '124', value: 18, balance: 18, issueDate: '2026-07-02', recipientName: 'Legion Grand band', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '127', value: 50, balance: 50, issueDate: '2026-11-29', recipientName: 'Tylon', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '128', value: 50, balance: 50, issueDate: '2026-11-29', recipientName: 'Tylon', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '131', value: 50, balance: 50, issueDate: '2026-12-16', recipientName: 'Ken M Greffin', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '133', value: 50, balance: 50, issueDate: '2026-12-22', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '134', value: 50, balance: 50, issueDate: '2026-12-21', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '136', value: 25, balance: 25, issueDate: '2026-12-23', recipientName: 'Don', recipientPhone: '5192761766', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '135', value: 25, balance: 25, issueDate: '2026-12-23', recipientName: 'Don', recipientPhone: '5192761766', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '137', value: 25, balance: 25, issueDate: '2026-12-23', recipientName: 'Don', recipientPhone: '5192761766', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '138', value: 50, balance: 50, issueDate: '2026-09-11', recipientName: '', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '141', value: 70, balance: 70, issueDate: '2026-08-01', recipientName: 'John', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
  { sheetCode: '150', value: 25, balance: 25, issueDate: '2026-02-06', recipientName: 'Anuable Baufield', recipientPhone: '', recipientEmail: '', isIssued: true, status: 'Active' },
];

async function resolveRestaurant() {
  if (process.env.RESTAURANT_ID) {
    const byId = await Restaurant.findById(process.env.RESTAURANT_ID).lean();
    if (!byId) {
      throw new Error(`No restaurant found with RESTAURANT_ID=${process.env.RESTAURANT_ID}`);
    }
    return byId;
  }

  const slug = process.env.NEXT_PUBLIC_DEFAULT_RESTAURANT_SLUG;
  if (slug) {
    const bySlug = await Restaurant.findOne({ slug }).lean();
    if (bySlug) return bySlug;
  }

  const first = await Restaurant.findOne({ isActive: true }).lean();
  if (!first) {
    throw new Error('No active restaurant found in database. Set RESTAURANT_ID env var.');
  }
  return first;
}

async function main() {
  let savedCount = 0;
  let failedCount = 0;

  try {
    console.log('🔌 Connecting to MongoDB...');
    await mongoose.connect(MONGODB_URI, {
      bufferCommands: false,
      serverSelectionTimeoutMS: 5000,
    });
    console.log('✅ Connected to MongoDB');

    const restaurant = await resolveRestaurant();
    const giftcardData = TEST_FIRST_ROW_ONLY
      ? [allGiftcardData[0]]
      : allGiftcardData.slice(1);

    console.log(`🏪 Target restaurant: ${restaurant.name} (${restaurant._id})`);
    console.log(`🧪 Mode: ${TEST_FIRST_ROW_ONLY ? 'TEST (Row 1 only)' : 'ALL REMAINING (Rows 2–74)'}`);
    console.log(`📋 Total cards to process: ${giftcardData.length}\n`);

    for (let i = 0; i < giftcardData.length; i++) {
      const row = giftcardData[i];
      const indexLabel = `[${i + 1}/${giftcardData.length}]`;
      const sheetCode = String(row.sheetCode).trim();
      const recipientName = row.recipientName?.trim() || sheetCode;
      const recipientPhone = row.recipientPhone?.trim() || '';
      const recipientEmail = row.recipientEmail?.trim() || '';
      const value = Number(row.value);
      const balance = row.balance !== undefined && row.balance !== null ? Number(row.balance) : value;
      const status = row.status || 'Active';

      try {
        const code = await generateUniqueCode(restaurant._id);
        const batchId = new mongoose.Types.ObjectId().toString();

        const doc = new Giftcard({
          restaurant: restaurant._id,
          batchId,
          code,
          name: sheetCode,
          recipientName,
          recipientPhone,
          recipientEmail,
          issueDate: row.issueDate ? parseIssueDate(row.issueDate) : undefined,
          isIssued: row.isIssued ?? true,
          paymentMethod: row.paymentMethod !== undefined ? row.paymentMethod : 'Cash',
          cardType: null,
          discountType: 'amount',
          value,
          balance,
          history: [],
          status,
        });

        const saved = await doc.save();
        savedCount++;
        console.log(
          `${indexLabel} ✅ SAVED    sheetCode="${sheetCode}" -> code="${saved.code}" | batchId="${saved.batchId}" | name="${saved.name}" | recipientName="${saved.recipientName}" | value=${saved.value} | balance=${saved.balance} | paymentMethod=${saved.paymentMethod} | status=${saved.status} | _id=${saved._id}`
        );
      } catch (err) {
        failedCount++;
        console.error(`${indexLabel} ❌ FAILED   sheetCode="${sheetCode}" -> ${err.message}`);
      }
    }

    console.log('\n--- Summary ---');
    console.log(`Saved:  ${savedCount}`);
    console.log(`Failed: ${failedCount}`);
  } catch (err) {
    console.error('❌ Import error:', err.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
    console.log('🔌 Disconnected from MongoDB');
  }
}

main();
