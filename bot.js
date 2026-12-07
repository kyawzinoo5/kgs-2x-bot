require('dotenv').config();
const http = require('http');
const { Telegraf } = require('telegraf');
const axios = require('axios');

const PORT = process.env.PORT || 3000;
http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('KGS Double Diamond Checker Bot is Running!\n');
}).listen(PORT, () => console.log(`Server listening on port ${PORT}`));

const bot = new Telegraf(process.env.BOT_TOKEN);

// Region အလိုက် Codashop Endpoints များ (Myanmar, Singapore, Global)
const ENDPOINTS = [
  { url: 'https://order-sg.codashop.com/initPayment.action', origin: 'https://www.codashop.com', lang: 'en_US' },
  { url: 'https://order-sg.codashop.com/initPayment.action', origin: 'https://www.codashop.com', lang: 'my_MM' },
  { url: 'https://order-id.codashop.com/initPayment.action', origin: 'https://www.codashop.com', lang: 'id_ID' },
];

async function queryCodashop(userId, zoneId, productId) {
  for (const ep of ENDPOINTS) {
    try {
      const payload = new URLSearchParams({
        'voucherPricePoint.id': String(productId),
        'voucherPricePoint.price': '1000',
        'voucherPricePoint.variablePrice': '0',
        'user.userId': String(userId),
        'user.zoneId': String(zoneId),
        'voucherTypeName': 'MOBILE_LEGENDS',
        'shopLang': ep.lang,
      });

      const res = await axios.post(ep.url, payload.toString(), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'Origin': ep.origin,
          'Referer': `${ep.origin}/`,
          'User-Agent': 'Mozilla/5.0 (Linux; Android 13; SM-G991B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Mobile Safari/537.36',
          'Accept': 'application/json, text/plain, */*',
        },
        timeout: 8000,
      });

      if (res.data && typeof res.data === 'object') {
        return res.data;
      }
    } catch (e) {
      // နောက် Endpoint တစ်ခု ဆက်စမ်းမည်
    }
  }
  return null;
}

// Fallback IGN စစ်ဆေးခြင်း (Codashop IP Block ဖြစ်နေလျှင် IGN ထွက်လာစေရန်)
async function fetchFallbackIGN(userId, zoneId) {
  const fallbackApis = [
    `https://api.isan.eu.org/nickname/ml?id=${userId}&zone=${zoneId}`,
    `https://v1.apigames.id/merchant/M230117ZJJG8463OR/cek-username/mobilelegend?user_id=${userId}${zoneId}&signature=auto`,
  ];
  for (const apiUrl of fallbackApis) {
    try {
      const res = await axios.get(apiUrl, { timeout: 6000 });
      const name = res.data?.name || res.data?.data?.username || res.data?.username;
      if (name) return String(name).trim();
    } catch (e) {}
  }
  return null;
}

async function checkDoubleDiamondReal(userId, zoneId) {
  // 2X Double Diamond Product IDs (Standard + Regional Variants)
  const doubleDiaPackages = [
    { label: '50 + 50 Dia', ids: ['212', '27598', '13'] },
    { label: '150 + 150 Dia', ids: ['213', '27599', '23'] },
    { label: '250 + 250 Dia', ids: ['214', '27600', '25'] },
    { label: '500 + 500 Dia', ids: ['215', '27601', '26'] },
  ];

  let ign = null;
  let codashopReachable = false;
  const results = [];

  for (const pkg of doubleDiaPackages) {
    let pkgStatus = null;

    for (const pid of pkg.ids) {
      const data = await queryCodashop(userId, zoneId, pid);
      if (!data) continue;

      codashopReachable = true;
      const rawText = JSON.stringify(data).toLowerCase();

      if (!ign && data?.confirmationFields?.username) {
        ign = decodeURIComponent(data.confirmationFields.username.replace(/\+/g, ' '));
      }

      const isClaimed =
        rawText.includes('limit') ||
        rawText.includes('exceed') ||
        rawText.includes('already') ||
        data?.RESULT_CODE === '10004';

      const isValid =
        data?.RESULT_CODE === '10001' ||
        data?.success === true ||
        Boolean(data?.confirmationFields?.username);

      if (isValid || isClaimed) {
        pkgStatus = isValid && !isClaimed;
        break;
      }
    }

    results.push({
      label: pkg.label,
      available: pkgStatus,
    });
  }

  // Codashop မှ IGN မရပါက Fallback API မှ IGN ဆွဲထုတ်ခြင်း
  if (!ign) {
    ign = await fetchFallbackIGN(userId, zoneId);
  }

  if (!ign) {
    throw new Error('အကောင့်ရှာမတွေ့ပါ — User ID နှင့် Zone ID မှန်ကန်ကြောင်း ပြန်စစ်ပါ။');
  }

  return { ign, results, codashopReachable };
}

// "2x 250273787 9298", "/2x 250273787(9298)", "250273787 (9298)" အားလုံး ဖတ်နိုင်အောင် ပြင်ဆင်ခြင်း
bot.hears(/^(?:\/2x|2x)?\s*(\d{5,12})[\s\(\)\-]+(\d{3,6})\)?$/i, async (ctx) => {
  const userId = ctx.match[1];
  const zoneId = ctx.match[2];

  const loadingMsg = await ctx.reply(
    `🔍 *MLBB 2X Bonus စစ်ဆေးနေပါသည်...*\n🆔 ID: \`${userId} (${zoneId})\``,
    { parse_mode: 'Markdown', reply_to_message_id: ctx.message.message_id }
  );

  try {
    const { ign, results, codashopReachable } = await checkDoubleDiamondReal(userId, zoneId);

    const statusLines = results
      .map((r) => {
        if (!codashopReachable || r.available === null) {
          return `🔹 *${r.label}:* ⚠️ စစ်ဆေးမှု ခေတ္တပိတ်ထားသည် (Server Limit)`;
        }
        return `🔹 *${r.label}:* ${r.available ? '✅ ကျန်သေးသည် (Available)' : '❌ ဝယ်ပြီးသား (Claimed)'}`;
      })
      .join('\n');

    const replyText =
      `💎 *MLBB Double Diamond (2X) Result*\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *IGN:* \`${ign}\`\n` +
      `🆔 *ID:* \`${userId} (${zoneId})\`\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `${statusLines}\n` +
      `━━━━━━━━━━━━━━━━━━━━\n` +
      `⚡ Checked by *KGS 2X Checker*`;

    await ctx.telegram.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      undefined,
      replyText,
      { parse_mode: 'Markdown' }
    );
  } catch (error) {
    await ctx.telegram.editMessageText(
      ctx.chat.id,
      loadingMsg.message_id,
      undefined,
      `⚠️ *စစ်ဆေး၍ မရပါ*\n${error.message}`,
      { parse_mode: 'Markdown' }
    );
  }
});

bot.command(['start', 'help'], (ctx) => {
  ctx.reply(
    `💎 *KGS Double Diamond (2X) Checker*\n\n` +
    `Group ထဲတွင် အောက်ပါပုံစံများဖြင့် စစ်နိုင်ပါသည်:\n` +
    `👉 \`2x 250273787 9298\`\n` +
    `👉 \`/2x 250273787(9298)\`\n` +
    `👉 \`250273787 (9298)\``,
    { parse_mode: 'Markdown' }
  );
});

bot.launch().then(() => console.log('KGS 2X Checker Bot is running!'));

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
